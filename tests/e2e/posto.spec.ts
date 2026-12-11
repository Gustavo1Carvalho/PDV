import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Fluxo do posto (Fase 2): cadastrar frentista → abrir caixa → abastecer por
 * valor e por litros → conferir número da venda e baixa dos tanques → fechar
 * com diferença zero deixando o troco na gaveta → detalhe no histórico →
 * próxima abertura sugere o fundo → painel com o resumo de hoje.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");
test.describe.configure({ mode: "serial" });

const brl = (s: string) => new RegExp(s.replace(/\s/g, "\\s").replace("$", "\\$"));

test("posto: abastecimentos, tanques e fechamento conferindo", async ({ page }, info) => {
  test.setTimeout(180_000);
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const email = `e2e-posto-${Date.now()}-${info.project.name}@balcao.test`;
  const senha = "senha-de-teste-123";
  const { data: criado, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome: "PEDRO DA SILVA" } });
  expect(error).toBeNull();
  const userId = criado.user!.id;

  const dono = createClient(url!, publica!, { auth: { persistSession: false } });
  await dono.auth.signInWithPassword({ email, password: senha });
  const { data: lojaId } = await admin.rpc("_criar_loja", { p_dono: criado.user!.id, p_nome: "Posto E2E", p_segmento: "posto" });
  // Tanques medidos com 5.000 L cada.
  await admin.from("tanques").update({ estoque_litros: 5000, estoque_contado_em: new Date().toISOString() }).eq("loja_id", lojaId!);

  const tanque = async (nome: string) =>
    Number((await admin.from("tanques").select("estoque_litros").eq("loja_id", lojaId!).eq("nome", `Tanque ${nome}`).single()).data!.estoque_litros);

  try {
    await page.goto("/entrar");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(senha);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/painel/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Olá, Pedro" })).toBeVisible(); // nome sem caixa alta

    // ── Frentista pelo Configurações ─────────────────────────────────────
    await page.goto("/configuracoes");
    await page.getByLabel("Nome", { exact: true }).fill("Zé");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await expect(page.getByText("Zé", { exact: true })).toBeVisible({ timeout: 15_000 });

    // ── Abrir o caixa ────────────────────────────────────────────────────
    await page.goto("/vender");
    await expect(page.getByRole("heading", { name: "Caixa fechado" })).toBeVisible({ timeout: 20_000 });
    await page.getByLabel("Fundo de troco").click();
    await page.keyboard.type("10000");
    await page.getByRole("button", { name: "Abrir caixa" }).click();
    await expect(page.getByRole("button", { name: /^Gasolina comum/ })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("5.000 L no tanque").first()).toBeVisible();

    // ── Abastecimento 1: Gasolina comum por valor, R$ 50,00 em dinheiro ──
    await page.getByRole("button", { name: /^Gasolina comum/ }).click();
    await page.getByLabel(/^Valor/).click();
    await page.keyboard.type("5000");
    await expect(page.getByText("= 7,949 L")).toBeVisible();
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await page.getByLabel("Frentista").click();
    await page.getByRole("option", { name: "Zé" }).click();
    await page.keyboard.press("F4");
    await page.getByRole("radio", { name: "Dinheiro" }).click();
    await page.getByLabel("Valor recebido").click();
    await page.keyboard.type("5000");
    await page.getByRole("button", { name: /Finalizar venda/ }).click();
    await expect(page.getByRole("heading", { name: "Venda nº 1 finalizada" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByLabel(/Cupom para bobina/)).toContainText("Bico 1");
    await page.getByRole("button", { name: "Nova venda" }).click();

    // ── Abastecimento 2: Etanol por litros, 10 L no Pix ──────────────────
    await page.getByRole("button", { name: /^Etanol/ }).click();
    await page.getByRole("radio", { name: "Litros" }).click();
    await page.getByLabel(/^Litros/).fill("10");
    await expect(page.getByText(brl("= R$ 43,90"))).toBeVisible();
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await page.getByLabel("Frentista").click();
    await page.getByRole("option", { name: "Zé" }).click();
    await page.keyboard.press("F4");
    await page.getByRole("radio", { name: "Pix" }).click();
    await page.getByRole("button", { name: /Finalizar venda/ }).click();
    await expect(page.getByRole("heading", { name: "Venda nº 2 finalizada" })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Nova venda" }).click();

    // ── Banco: numeração e baixa nos tanques ─────────────────────────────
    const { data: vendas } = await admin.from("vendas").select("numero, total_centavos").eq("loja_id", lojaId!).order("numero");
    expect(vendas).toEqual([{ numero: 1, total_centavos: 5000 }, { numero: 2, total_centavos: 4390 }]);
    expect(await tanque("Gasolina comum")).toBeCloseTo(5000 - 7.949, 3);
    expect(await tanque("Etanol")).toBeCloseTo(4990, 3);

    // ── Fechar: 100 + 50 em dinheiro = 150; fica 100 na gaveta ───────────
    await page.goto("/caixa");
    await expect(page.getByRole("heading", { name: "Caixa aberto" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Acerto por frentista")).toBeVisible();
    await page.getByRole("button", { name: "Fechar caixa" }).click();
    const dialogo = page.getByRole("dialog");
    await dialogo.getByLabel("Dinheiro contado na gaveta").click();
    await page.keyboard.type("15000");
    await expect(dialogo.getByText(/confere/)).toBeVisible();
    await expect(dialogo.getByLabel("Fica na gaveta para o próximo caixa")).toHaveValue(brl("R$ 100,00"));
    await expect(dialogo.getByText(brl("Retirar da gaveta: R$ 50,00"))).toBeVisible();
    await dialogo.getByRole("button", { name: "Fechar caixa" }).click();
    await expect(page.getByRole("heading", { name: "Caixa fechado" })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Concluir" }).click();

    // ── Histórico: clicar abre o detalhe ─────────────────────────────────
    await expect(page.getByRole("cell", { name: /confere/ })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("cell", { name: "Pedro da Silva" })).toBeVisible();
    await page.getByRole("button", { name: "Ver o caixa nº 1" }).click();
    const detalhe = page.getByRole("dialog");
    await expect(detalhe.getByRole("heading", { name: "Caixa nº 1" })).toBeVisible();
    await expect(detalhe.getByText(brl("R$ 43,90")).first()).toBeVisible(); // Pix
    await expect(detalhe.getByText("Ficou na gaveta (próximo fundo)")).toBeVisible();
    await expect(detalhe.getByText("Nenhum movimento neste caixa.")).toBeVisible();
    await page.keyboard.press("Escape");

    // ── Próxima abertura sugere o que ficou na gaveta ────────────────────
    await page.goto("/vender");
    await expect(page.getByLabel("Fundo de troco")).toHaveValue(brl("R$ 100,00"), { timeout: 20_000 });
    await expect(page.getByText(/ficou na gaveta no último fechamento/)).toBeVisible();
    // Digitar por cima da sugestão troca o valor (antes juntava: R$ 1.000.050,00).
    await page.getByLabel("Fundo de troco").click();
    await page.keyboard.type("5000");
    await expect(page.getByLabel("Fundo de troco")).toHaveValue(brl("R$ 50,00"));

    // ── Painel: resumo de hoje ───────────────────────────────────────────
    await page.goto("/painel");
    await expect(page.getByRole("heading", { name: "Hoje na loja" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(brl("R$ 93,90")).first()).toBeVisible();
    await expect(page.getByText("17,949 L").first()).toBeVisible();
  } finally {
    await admin.from("lojas").delete().eq("id", lojaId!);
    await admin.auth.admin.deleteUser(userId);
  }
});
