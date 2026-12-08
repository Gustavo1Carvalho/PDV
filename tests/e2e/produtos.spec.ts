import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Etapa 3A: cadastro de produto, entrada com custo médio, contagem, ajuste,
 * histórico, etiqueta de balança na venda, importação de planilha e "+ CX".
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");
test.describe.configure({ mode: "serial" });

const brl = (s: string) => new RegExp(s.replace(/\s/g, "\\s").replace("$", "\\$"));
const ean13 = (doze: string) => doze + ((10 - ([...doze].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0) % 10)) % 10);

async function prepararLoja(segmento: "comercio" | "distribuidora", projeto: string) {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const email = `e2e-prod-${segmento}-${Date.now()}-${projeto}@balcao.test`;
  const senha = "senha-de-teste-123";
  const { data: criado, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome: "Dona E2E" } });
  expect(error).toBeNull();
  const dona = createClient(url!, publica!, { auth: { persistSession: false } });
  await dona.auth.signInWithPassword({ email, password: senha });
  const { data: lojaId } = await admin.rpc("_criar_loja", { p_dono: criado.user!.id, p_nome: `Loja E2E ${segmento}`, p_segmento: segmento });
  return {
    admin,
    email,
    senha,
    lojaId: lojaId!,
    limpar: async () => {
      await admin.from("lojas").delete().eq("id", lojaId!);
      await admin.auth.admin.deleteUser(criado.user!.id);
    },
  };
}

async function entrar(page: Page, email: string, senha: string) {
  await page.goto("/entrar");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/painel/, { timeout: 20_000 });
}

async function acao(page: Page, produto: string, item: string) {
  await page.getByRole("button", { name: `Ações de ${produto}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

test("comércio: cadastro, estoque com custo médio, balança e planilha", async ({ page }, info) => {
  test.setTimeout(240_000);
  const loja = await prepararLoja("comercio", info.project.name);
  const linha = (nome: string) => page.getByRole("row", { name: new RegExp(nome) });

  try {
    await entrar(page, loja.email, loja.senha);
    await page.goto("/produtos");

    // ── Novo produto com estoque inicial ─────────────────────────────────
    await page.getByRole("button", { name: "Novo produto" }).click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Nome", { exact: true }).fill("Café E2E 500 g");
    await form.getByLabel("Preço de venda").click();
    await page.keyboard.type("1890");
    await form.getByLabel("Custo", { exact: true }).click();
    await page.keyboard.type("1000");
    await form.getByLabel("Código de barras").fill(ean13("789555000001"));
    await form.getByLabel("Estoque atual").fill("10");
    await form.getByRole("button", { name: "Cadastrar produto" }).click();
    await expect(linha("Café E2E 500 g")).toContainText("10 un", { timeout: 15_000 });
    await expect(linha("Café E2E 500 g")).toContainText(brl("R$ 10,00"));

    // ── Entrada: 10 un por R$ 120,00 → custo médio R$ 11,00 ──────────────
    await acao(page, "Café E2E 500 g", "Entrada de mercadoria");
    const dlg = page.getByRole("dialog");
    await dlg.getByLabel("Quantidade que chegou").fill("10");
    await dlg.getByLabel("Valor pago (total)").click();
    await page.keyboard.type("12000");
    await expect(dlg.getByText(brl("R$ 11,00 por unidade"))).toBeVisible();
    await dlg.getByLabel("Fornecedor").fill("Atacado E2E");
    await dlg.getByRole("button", { name: "Registrar entrada" }).click();
    await expect(linha("Café E2E 500 g")).toContainText("20 un", { timeout: 15_000 });
    await expect(linha("Café E2E 500 g")).toContainText(brl("R$ 11,00"));

    // ── Contagem: 18 (diferença −2) ──────────────────────────────────────
    await acao(page, "Café E2E 500 g", "Contagem");
    await page.getByRole("dialog").getByLabel("Quantidade contada").fill("18");
    await expect(page.getByRole("dialog").getByText("−2 un")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Registrar contagem" }).click();
    await expect(linha("Café E2E 500 g")).toContainText("18 un", { timeout: 15_000 });

    // ── Ajuste: tirar 1 por quebra ───────────────────────────────────────
    await acao(page, "Café E2E 500 g", "Ajuste (perda, quebra…)");
    await page.getByRole("dialog").getByLabel("Quantidade").fill("1");
    await page.getByRole("dialog").getByRole("button", { name: "Quebra" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Registrar ajuste" }).click();
    await expect(linha("Café E2E 500 g")).toContainText("17 un", { timeout: 15_000 });

    // ── Vários códigos: acrescentar (com conferência do dígito) e remover ─
    const primeiro = ean13("789555000001");
    const segundo = ean13("789555000002");
    await acao(page, "Café E2E 500 g", "Editar produto");
    const cods = page.getByRole("dialog").getByRole("group", { name: "Códigos de barras" });
    await expect(cods.getByRole("listitem")).toHaveCount(1);
    await expect(cods.getByRole("listitem")).toContainText(primeiro);
    const novoCod = cods.getByLabel("Acrescentar código de barras");
    // dígito verificador errado: avisa e não acrescenta no primeiro toque
    await novoCod.fill(segundo.slice(0, 12) + ((Number(segundo[12]) + 1) % 10));
    await expect(cods.getByText("Esse código parece estar errado, confira.")).toBeVisible();
    await cods.getByRole("button", { name: "Acrescentar", exact: true }).click();
    await expect(cods.getByRole("button", { name: "Acrescentar mesmo assim" })).toBeVisible();
    await expect(cods.getByRole("listitem")).toHaveCount(1);
    // código certo: acrescenta e o primeiro continua
    await novoCod.fill(segundo);
    await expect(cods.getByText("Esse código parece estar errado, confira.")).toBeHidden();
    await novoCod.press("Enter");
    await expect(cods.getByRole("listitem")).toHaveCount(2, { timeout: 15_000 });
    await expect(cods).toContainText(primeiro);
    // remover o primeiro (com confirmação)
    await cods.getByRole("button", { name: `Remover o código ${primeiro}` }).click();
    await cods.getByRole("button", { name: "Remover", exact: true }).click();
    await expect(cods.getByRole("listitem")).toHaveCount(1, { timeout: 15_000 });
    await expect(cods).toContainText(segundo);
    await page.keyboard.press("Escape");

    // ── Histórico ────────────────────────────────────────────────────────
    await acao(page, "Café E2E 500 g", "Histórico");
    const hist = page.getByRole("dialog");
    await expect(hist.getByText("Atacado E2E", { exact: false })).toBeVisible({ timeout: 15_000 });
    await expect(hist.getByText("Quebra", { exact: false })).toBeVisible();
    await expect(hist.getByText("Código removido")).toBeVisible();
    await expect(hist.getByText(`${primeiro} · removido por`, { exact: false })).toBeVisible();
    // contagem inicial, entrada, contagem, ajuste, 2 códigos acrescentados, 1 removido
    await expect(hist.getByRole("listitem")).toHaveCount(7);
    await page.keyboard.press("Escape");

    // ── Código de balança na banana ──────────────────────────────────────
    await acao(page, "Banana prata", "Editar produto");
    await page.getByRole("dialog").getByLabel("Código na balança").fill("0001");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar alterações" }).click();
    await expect(linha("Banana prata")).toContainText("balança 0001", { timeout: 15_000 });

    // ── Venda com etiqueta da balança (R$ 8,74) ──────────────────────────
    await page.goto("/vender");
    await page.getByLabel("Fundo de troco").click();
    await page.keyboard.type("5000");
    await page.getByRole("button", { name: "Abrir caixa" }).click();
    const busca = page.getByLabel("Buscar produto ou ler código de barras");
    await expect(busca).toBeFocused({ timeout: 20_000 });
    await page.keyboard.type(ean13("200010000874"), { delay: 5 });
    await page.keyboard.press("Enter");
    const carrinho = page.getByRole("complementary", { name: "Carrinho" });
    await expect(carrinho.getByText("Banana prata")).toBeVisible();
    await expect(carrinho.getByText(/etiqueta da balança/)).toBeVisible();
    await expect(carrinho.getByText(brl("R$ 8,74")).first()).toBeVisible();
    // vale o que foi lido: venda pelo banco
    await page.keyboard.press("F4");
    await page.getByRole("radio", { name: "Pix" }).click();
    await page.getByRole("button", { name: /Finalizar venda/ }).click();
    await expect(page.getByRole("heading", { name: "Venda nº 1 finalizada" })).toBeVisible({ timeout: 20_000 });
    const { data: item } = await loja.admin.from("venda_itens").select("nome, quantidade, total_centavos").eq("loja_id", loja.lojaId).single();
    expect(item).toEqual({ nome: "Banana prata", quantidade: 1.25, total_centavos: 874 });
    await page.getByRole("button", { name: "Nova venda" }).click();

    // ── Importação de planilha ───────────────────────────────────────────
    await page.goto("/produtos/importar");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Baixar modelo de planilha" }).click()]);
    expect(download.suggestedFilename()).toBe("modelo-produtos-balcao.csv");
    const csv = ["nome;categoria;preco;custo;estoque", "Sabonete E2E;Higiene;2,49;1,50;48", "Feijão carioca 1 kg;;9,49;;"].join("\r\n");
    await page.getByLabel("Arquivo da planilha").setInputFiles({ name: "produtos.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
    await expect(page.getByText("1 novo · 1 atualiza um produto existente", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Importar 2 produtos" }).click();
    await expect(page.getByText("Planilha importada.")).toBeVisible({ timeout: 20_000 });
    await page.goto("/produtos");
    await expect(linha("Sabonete E2E")).toContainText("48 un");
    await expect(linha("Feijão carioca 1 kg")).toContainText(brl("R$ 9,49"));
  } finally {
    await loja.limpar();
  }
});

test("distribuidora: + CX no cartão e economia da caixa", async ({ page }, info) => {
  test.setTimeout(120_000);
  const loja = await prepararLoja("distribuidora", info.project.name);
  try {
    await entrar(page, loja.email, loja.senha);
    await page.goto("/vender");
    await page.getByLabel("Fundo de troco").click();
    await page.keyboard.type("5000");
    await page.getByRole("button", { name: "Abrir caixa" }).click();
    // 12 × 3,99 = 47,88; caixa 44,90 → economia 2,98
    const botao = page.getByRole("button", { name: "Adicionar 1 caixa de Cerveja lata 350 ml (12 unidades)" });
    await expect(botao).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(brl("economia de R$ 2,98")).first()).toBeVisible();
    await botao.click();
    await botao.click();
    const carrinho = page.getByRole("complementary", { name: "Carrinho" });
    await expect(carrinho.getByText(/2 cx × R\$\s44,90/)).toBeVisible();
    await expect(carrinho.getByText(brl("economia de R$ 5,96"))).toBeVisible();
    await expect(carrinho.getByText(brl("R$ 89,80")).first()).toBeVisible();
  } finally {
    await loja.limpar();
  }
});
