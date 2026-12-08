import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Etapa 4E: "Cobrar pelo WhatsApp" (mensagem com nome, loja, saldo e a chave
 * Pix só quando a loja tem) e destaque de quem está há 30+ dias sem pagar —
 * no painel, na lista (filtro) e na conta do cliente.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");

async function entrar(page: Page, email: string, senha: string) {
  await page.goto("/entrar");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/painel/, { timeout: 20_000 });
}

/** Texto da mensagem dentro do link do WhatsApp. */
const textoDo = (href: string | null) => new URL(href!).searchParams.get("text") ?? "";

test("cobrança do fiado: 30+ dias em destaque e Cobrar pelo WhatsApp com e sem chave Pix", async ({ page }, info) => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const stamp = `${Date.now()}-${info.project.name}`;
  const senha = "senha-de-teste-123";
  const { data: d } = await admin.auth.admin.createUser({ email: `e2e-cob-dona-${stamp}@balcao.test`, password: senha, email_confirm: true, user_metadata: { nome: "Dona Cobrança" } });
  const dona = createClient(url!, publica!, { auth: { persistSession: false } });
  await dona.auth.signInWithPassword({ email: d.user!.email!, password: senha });
  const nomeLoja = `Mercadinho Cobrança ${stamp.slice(-6)}`;
  const { data: lojaId } = await admin.rpc("_criar_loja", { p_dono: d.user!.id, p_nome: nomeLoja, p_segmento: "comercio" });

  try {
    const { data: arroz } = await admin.from("produtos").select("id").eq("loja_id", lojaId!).eq("nome", "Arroz branco tipo 1 5 kg").single();
    await dona.rpc("abrir_caixa", { p_loja: lojaId!, p_fundo_centavos: 10000 });
    const cliente = async (nome: string, telefone: string | null) =>
      (await dona.rpc("salvar_cliente", { p_cliente: { loja_id: lojaId, nome, telefone } })).data as string;
    /** compra a prazo de N arroz feita há `dias` dias */
    const fiado = async (clienteId: string, qtd: number, dias: number) => {
      const { data } = await dona.rpc("finalizar_venda", {
        p_venda: { loja_id: lojaId, chave: randomUUID(), cliente_id: clienteId, itens: [{ produto_id: arroz!.id, quantidade: String(qtd) }], pagamentos: [{ forma: "prazo", valor_centavos: 2790 * qtd }] },
      });
      const venda = (data as { venda_id: string }).venda_id;
      await admin.from("vendas").update({ created_at: new Date(Date.now() - dias * 86_400_000).toISOString() }).eq("id", venda);
    };
    const maria = await cliente("Maria Atrasada", "11987654321");
    await fiado(maria, 2, 45);
    const ze = await cliente("Zé Sem Telefone", null);
    await fiado(ze, 1, 5);

    // ── Painel: cartão dos 30+ dias leva à lista filtrada ───────────────
    await entrar(page, d.user!.email!, senha);
    const cartao = page.getByRole("link", { name: /cliente há 30 dias ou mais sem pagar/ });
    await expect(cartao).toContainText("R$ 55,80", { timeout: 20_000 });
    await expect(cartao).toContainText("1 cliente para cobrar");
    await cartao.click();
    await expect(page).toHaveURL(/\/clientes\?situacao=atrasados/, { timeout: 20_000 });
    await expect(page.getByRole("radio", { name: "30+ dias sem pagar" })).toBeChecked();
    const linhas = page.getByRole("row").filter({ has: page.getByRole("link", { name: /^Cliente / }) });
    await expect(linhas).toHaveCount(1, { timeout: 20_000 });
    await expect(linhas.first()).toContainText("Maria Atrasada");
    await expect(linhas.first()).toContainText("45 dias sem pagar");

    // ── Cobrar sem chave Pix: a mensagem sai sem o Pix ──────────────────
    const cobrar = page.getByRole("link", { name: "Cobrar Maria Atrasada pelo WhatsApp" });
    await expect(cobrar).toHaveAttribute("href", /^https:\/\/wa\.me\/5511987654321\?text=/);
    await expect(cobrar).toHaveAttribute("target", "_blank");
    const semPix = textoDo(await cobrar.getAttribute("href"));
    expect(semPix).toContain(`Olá, Maria! Aqui é do ${nomeLoja}.`);
    expect(semPix).toMatch(/Seu saldo em aberto conosco é de R\$\s55,80\./);
    expect(semPix).not.toContain("Pix");

    // ── Dona cadastra a chave Pix em Configurações ──────────────────────
    await page.goto("/configuracoes");
    await page.getByLabel(/Chave Pix/).fill("pix@mercadinho.test");
    await page.getByRole("button", { name: "Salvar configurações" }).click();
    await expect(page.getByText("Configurações da loja salvas.")).toBeVisible({ timeout: 15_000 });

    // ── Conta do cliente: dias sem pagar e Cobrar com a chave Pix ───────
    await page.goto(`/clientes/${maria}`);
    await expect(page.getByRole("heading", { name: "Maria Atrasada" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/^45 dias sem pagar \(desde \d{2}\/\d{2}\/\d{4}\)$/)).toBeVisible();
    const cobrarConta = page.getByRole("link", { name: "Cobrar Maria Atrasada pelo WhatsApp" });
    await expect(cobrarConta).toContainText("Cobrar pelo WhatsApp");
    expect(textoDo(await cobrarConta.getAttribute("href"))).toContain("Pode pagar pelo Pix: pix@mercadinho.test");

    // ── Cliente sem telefone: explica em vez do botão ───────────────────
    await page.goto(`/clientes/${ze}`);
    await expect(page.getByRole("heading", { name: "Zé Sem Telefone" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Cadastre o telefone para cobrar pelo WhatsApp")).toBeVisible();
    await expect(page.getByText("5 dias sem pagar", { exact: false })).toBeVisible();
    await expect(page.getByRole("link", { name: /pelo WhatsApp/ })).toHaveCount(0);
  } finally {
    if (lojaId) await admin.from("lojas").delete().eq("id", lojaId);
    await admin.auth.admin.deleteUser(d.user!.id);
  }
});
