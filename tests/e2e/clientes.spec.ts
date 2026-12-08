import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Etapa 3C: cadastro de cliente com CPF conferido, conta a prazo (fiado),
 * recebimento parcial com troco e comprovante, estorno com motivo, caixa e
 * painel ("A prazo em aberto").
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");
test.describe.configure({ mode: "serial" });

const brl = (s: string) => new RegExp(s.replace(/\s/g, "\\s").replace("$", "\\$"));

/** Cartão pelo rótulo, só o visível (o Next guarda a página anterior escondida). */
const cartao = (page: Page, rotulo: string) => page.getByText(rotulo, { exact: true }).locator("..").filter({ visible: true });

async function entrar(page: Page, email: string, senha: string) {
  await page.goto("/entrar");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/painel/, { timeout: 20_000 });
}

test("clientes: cadastro, fiado, recebimento com troco, estorno, caixa e painel", async ({ page }, info) => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const email = `e2e-clientes-${Date.now()}-${info.project.name}@balcao.test`;
  const senha = "senha-de-teste-123";
  const { data: criado, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome: "Dona E2E" } });
  expect(error).toBeNull();
  const dona = createClient(url!, publica!, { auth: { persistSession: false } });
  await dona.auth.signInWithPassword({ email, password: senha });
  const { data: lojaId } = await admin.rpc("_criar_loja", { p_dono: criado.user!.id, p_nome: "Mercadinho Clientes E2E", p_segmento: "comercio" });

  try {
    // Preparação pela API, como a dona: caixa aberto (R$ 100), cliente com limite e uma compra a prazo de R$ 55,80.
    const { data: arroz } = await admin.from("produtos").select("id").eq("loja_id", lojaId!).eq("nome", "Arroz branco tipo 1 5 kg").single();
    await dona.rpc("abrir_caixa", { p_loja: lojaId!, p_fundo_centavos: 10000 });
    const { data: maria, error: e1 } = await dona.rpc("salvar_cliente", { p_cliente: { loja_id: lojaId, nome: "Maria Fiado", telefone: "11987654321", limite_credito_centavos: 20000 } });
    expect(e1).toBeNull();
    const { data: venda, error: e2 } = await dona.rpc("finalizar_venda", {
      p_venda: { loja_id: lojaId, chave: randomUUID(), cliente_id: maria, itens: [{ produto_id: arroz!.id, quantidade: "2" }], pagamentos: [{ forma: "prazo", valor_centavos: 5580 }] },
    });
    expect(e2).toBeNull();
    const numeroVenda = (venda as { numero: number }).numero;

    await entrar(page, email, senha);

    // ── Painel: a prazo em aberto ────────────────────────────────────────
    await expect(cartao(page, "A prazo em aberto")).toContainText(brl("R$ 55,80"), { timeout: 20_000 });
    await expect(cartao(page, "A prazo em aberto")).toContainText("1 cliente devendo");

    // ── Lista ────────────────────────────────────────────────────────────
    await page.goto("/clientes");
    await expect(cartao(page, "A receber")).toContainText(brl("R$ 55,80"), { timeout: 20_000 });
    await page.getByRole("radio", { name: "Devendo" }).click();
    await expect(page).toHaveURL(/situacao=devendo/);
    await page.getByRole("link", { name: /^Cliente Maria Fiado, deve/ }).click();

    // ── Conta da cliente ─────────────────────────────────────────────────
    await expect(page.getByRole("heading", { name: "Maria Fiado" })).toBeVisible({ timeout: 15_000 });
    await expect(cartao(page, "Em aberto")).toContainText(brl("R$ 55,80"));
    await expect(page.getByText(brl("disponível R$ 144,20"))).toBeVisible();
    await expect(page.getByRole("list", { name: "Extrato" })).toContainText(`Compra · venda nº ${numeroVenda}`);

    // ── Receber R$ 30,00 em dinheiro, entregando R$ 50,00 ─────────────────
    await page.getByRole("button", { name: "Receber" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByRole("radio", { name: "Dinheiro" }).click();
    await dlg.getByLabel("Valor pago").click();
    for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace");
    await page.keyboard.type("3000");
    await expect(dlg.getByText("Fica devendo").locator("..")).toContainText(brl("R$ 25,80"));
    await dlg.getByLabel("Valor recebido").click();
    await page.keyboard.type("5000");
    await expect(dlg.getByText(brl("Troco: R$ 20,00"))).toBeVisible();
    await dlg.getByRole("button", { name: /Confirmar R\$\s30,00 em dinheiro/ }).click();
    const comprovante = dlg.getByLabel("Comprovante de pagamento");
    await expect(comprovante).toContainText("COMPROVANTE DE PAGAMENTO", { timeout: 15_000 });
    await expect(comprovante).toContainText(/Ainda em aberto\s+R\$ 25,80/);
    await expect(comprovante).toContainText(/Troco\s+R\$ 20,00/);
    await dlg.getByRole("button", { name: "Concluir" }).click();
    await expect(cartao(page, "Em aberto")).toContainText(brl("R$ 25,80"), { timeout: 15_000 });

    // ── Caixa: o dinheiro do fiado entra no esperado ─────────────────────
    await page.goto("/caixa");
    await expect(cartao(page, "Dinheiro na gaveta (esperado)")).toContainText(brl("R$ 130,00"), { timeout: 20_000 });
    await expect(page.getByText(/Fiado recebido · 1 pagamento/)).toBeVisible();

    // ── Estornar (lançado errado): volta para a conta e sai do caixa ──────
    await page.goto(`/clientes/${maria}`);
    await page.getByRole("button", { name: "Estornar recebimento nº 1" }).click();
    const est = page.getByRole("dialog");
    await expect(est.getByRole("button", { name: "Estornar" })).toBeDisabled();
    await est.getByRole("button", { name: "Valor digitado errado" }).click();
    await est.getByRole("button", { name: "Estornar" }).click();
    await expect(page.getByText(/Recebimento nº 1 estornado/)).toBeVisible({ timeout: 15_000 });
    await expect(cartao(page, "Em aberto")).toContainText(brl("R$ 55,80"), { timeout: 15_000 });
    await expect(page.getByRole("list", { name: "Extrato" })).toContainText("Estornado por Dona E2E");
    await expect(page.getByRole("button", { name: "Estornar recebimento nº 1" })).toHaveCount(0);

    // ── Quitar tudo no Pix ───────────────────────────────────────────────
    await page.getByRole("button", { name: "Receber" }).click();
    await page.getByRole("dialog").getByRole("radio", { name: "Pix" }).click();
    await page.getByRole("dialog").getByRole("button", { name: /Confirmar R\$\s55,80 em pix/ }).click();
    await expect(page.getByRole("dialog").getByLabel("Comprovante de pagamento")).toContainText("CONTA QUITADA", { timeout: 15_000 });
    await page.getByRole("dialog").getByRole("button", { name: "Concluir" }).click();
    await expect(page.getByText(/conta em dia/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Receber" })).toBeDisabled();

    await page.goto("/caixa");
    await expect(cartao(page, "Dinheiro na gaveta (esperado)")).toContainText(brl("R$ 100,00"), { timeout: 20_000 });
    await expect(page.getByText(/\+\sR\$\s55,80 de fiado recebido/)).toBeVisible();

    // ── Novo cliente: CPF errado é recusado; certo, abre a conta dele ─────
    await page.goto("/clientes");
    await page.getByRole("button", { name: "Novo cliente" }).click();
    const novo = page.getByRole("dialog");
    await novo.getByLabel("Nome").fill("João Novo");
    await novo.getByLabel(/CPF ou CNPJ/).fill("529.982.247-24");
    await novo.getByRole("button", { name: "Cadastrar" }).click();
    await expect(novo.getByText("CPF ou CNPJ inválido. Confira os números.")).toBeVisible({ timeout: 15_000 });
    await novo.getByLabel(/CPF ou CNPJ/).fill("52998224725");
    await expect(novo.getByLabel(/CPF ou CNPJ/)).toHaveValue("529.982.247-25");
    await novo.getByRole("button", { name: "Cadastrar" }).click();
    await expect(page.getByRole("heading", { name: "João Novo" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("529.982.247-25")).toBeVisible();
  } finally {
    await admin.from("lojas").delete().eq("id", lojaId!);
    await admin.auth.admin.deleteUser(criado.user!.id);
  }
});

test("venda a prazo acima do limite: operador é barrado na tela, com explicação", async ({ page }, info) => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const stamp = `${Date.now()}-${info.project.name}`;
  const senha = "senha-de-teste-123";
  const { data: d } = await admin.auth.admin.createUser({ email: `e2e-lim-dona-${stamp}@balcao.test`, password: senha, email_confirm: true, user_metadata: { nome: "Dona Limite" } });
  const opEmail = `e2e-lim-op-${stamp}@balcao.test`;
  const { data: o } = await admin.auth.admin.createUser({ email: opEmail, password: senha, email_confirm: true, user_metadata: { nome: "Operador Limite" } });
  const dona = createClient(url!, publica!, { auth: { persistSession: false } });
  await dona.auth.signInWithPassword({ email: `e2e-lim-dona-${stamp}@balcao.test`, password: senha });
  const { data: lojaId } = await admin.rpc("_criar_loja", { p_dono: d.user!.id, p_nome: "Mercadinho Limite E2E", p_segmento: "comercio" });

  try {
    await admin.from("membros").insert({ loja_id: lojaId!, user_id: o.user!.id, papel: "operador" });
    // limite de R$ 50,00 e já deve R$ 27,90 (compra feita pela dona)
    const { data: arroz } = await admin.from("produtos").select("id").eq("loja_id", lojaId!).eq("nome", "Arroz branco tipo 1 5 kg").single();
    const { data: cli } = await dona.rpc("salvar_cliente", { p_cliente: { loja_id: lojaId, nome: "Zé Limite", limite_credito_centavos: 5000 } });
    await dona.rpc("abrir_caixa", { p_loja: lojaId!, p_fundo_centavos: 0 });
    await dona.rpc("finalizar_venda", {
      p_venda: { loja_id: lojaId, chave: randomUUID(), cliente_id: cli, itens: [{ produto_id: arroz!.id, quantidade: "1" }], pagamentos: [{ forma: "prazo", valor_centavos: 2790 }] },
    });

    await entrar(page, opEmail, senha);
    await page.goto("/vender");
    await page.getByLabel("Fundo de troco").click();
    await page.keyboard.type("0");
    await page.getByRole("button", { name: "Abrir caixa" }).click();
    const busca = page.getByLabel("Buscar produto ou ler código de barras");
    await expect(busca).toBeVisible({ timeout: 20_000 });
    await busca.fill("arroz");
    await busca.press("Enter");
    await expect(page.getByRole("complementary", { name: "Carrinho" }).getByText("Arroz branco tipo 1 5 kg")).toBeVisible();

    await page.getByRole("button", { name: "Cliente" }).click();
    await page.getByLabel("Buscar cliente").fill("Zé");
    await expect(page.getByRole("dialog").getByText(/deve\sR\$\s27,90/)).toBeVisible({ timeout: 15_000 });
    await page.getByRole("dialog").getByRole("button", { name: /Zé Limite/ }).click();

    await page.keyboard.press("F4");
    await page.getByRole("radio", { name: "A prazo" }).click();
    const alerta = page.getByRole("dialog").getByRole("alert").filter({ hasText: "Passa do limite de crédito de Zé Limite." });
    await expect(alerta).toBeVisible({ timeout: 15_000 });
    await expect(alerta).toContainText(/Com esta compra:\s*R\$\s55,80\s*\(limite\s*R\$\s50,00\)/);
    await expect(alerta).toContainText("Peça a um gerente");
    await expect(page.getByRole("button", { name: /Finalizar venda/ })).toBeDisabled();

    // Pix passa normalmente
    await page.getByRole("radio", { name: "Pix" }).click();
    await expect(page.getByRole("button", { name: /Finalizar venda/ })).toBeEnabled();
  } finally {
    await admin.from("lojas").delete().eq("id", lojaId!);
    await admin.auth.admin.deleteUser(d.user!.id);
    await admin.auth.admin.deleteUser(o.user!.id);
  }
});
