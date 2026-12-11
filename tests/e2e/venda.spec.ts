import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { digitoVerificador } from "../../src/lib/codigo-barras";

/**
 * Fluxo da Fase 2 (comércio): abrir caixa → vender (busca, leitor USB, código
 * novo, quilo) → pagar com troco → cupom → queda de internet sem duplicar →
 * carrinho sobrevive ao recarregar → fechar caixa conferindo os totais.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");
test.describe.configure({ mode: "serial" });

const CODIGO_FEIJAO = "7891234567895";
const DOZE = `789${Date.now().toString().slice(-9)}`;
/** EAN-13 válido (com dígito verificador certo) e a mesma coisa digitada errado. */
const CODIGO_NOVO = DOZE + digitoVerificador(DOZE);
const CODIGO_ERRADO = DOZE + ((digitoVerificador(DOZE) + 1) % 10);

/** Leitor USB digitando na busca (o próprio campo recebe o código). */
async function lerNaBusca(page: Page, codigo: string) {
  await page.keyboard.type(codigo, { delay: 5 });
  await page.keyboard.press("Enter");
}

/**
 * Leitor USB com o foco FORA da busca. Dispara as teclas dentro da página, em
 * rajada, como o leitor faz. (O keyboard.type do Playwright carimba cada tecla
 * na hora em que consegue entregá-la; com o navegador ocupado isso cria
 * atrasos artificiais. Um leitor real usa a hora do sistema operacional.)
 */
async function lerForaDaBusca(page: Page, codigo: string) {
  await page.evaluate((c) => {
    const alvo = document.activeElement ?? document.body;
    for (const key of [...c, "Enter"]) alvo.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  }, codigo);
}

const brl = (s: string) => new RegExp(s.replace(/\s/g, "\\s").replace("$", "\\$"));

test("venda completa no comércio, do caixa ao fechamento", async ({ page }, info) => {
  test.setTimeout(180_000);
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const email = `e2e-venda-${Date.now()}-${info.project.name}@balcao.test`;
  const senha = "senha-de-teste-123";
  const { data: criado, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome: "Dona E2E" } });
  expect(error).toBeNull();
  const userId = criado.user!.id;

  // Prepara a loja pela API como a própria dona (respeita o RLS).
  const dona = createClient(url!, publica!, { auth: { persistSession: false } });
  await dona.auth.signInWithPassword({ email, password: senha });
  const { data: lojaId } = await admin.rpc("_criar_loja", { p_dono: criado.user!.id, p_nome: "Mercadinho E2E", p_segmento: "comercio" });
  // Preparação direta (administrador): pelo app, estoque e código só mudam pelas funções.
  await admin.from("produtos").update({ estoque: 50 }).eq("loja_id", lojaId!);
  const { data: feijao } = await admin.from("produtos").select("id").eq("loja_id", lojaId!).eq("nome", "Feijão carioca 1 kg").single();
  await admin.from("produto_codigos").insert({ loja_id: lojaId!, produto_id: feijao!.id, codigo: CODIGO_FEIJAO });

  try {
    await page.goto("/entrar");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(senha);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/painel/, { timeout: 20_000 });

    // ── Só vende com caixa aberto ─────────────────────────────────────────
    await page.goto("/vender");
    await expect(page.getByRole("heading", { name: "Caixa fechado" })).toBeVisible();
    await page.getByLabel("Fundo de troco").click();
    await page.keyboard.type("10000"); // calculadora: R$ 100,00
    await page.getByRole("button", { name: "Abrir caixa" }).click();
    const busca = page.getByLabel("Buscar produto ou ler código de barras");
    await expect(busca).toBeVisible({ timeout: 20_000 });
    await expect(busca).toBeFocused(); // foco sempre na busca

    // ── Busca pelo nome + Enter ───────────────────────────────────────────
    await busca.fill("arroz");
    await busca.press("Enter");
    const carrinho = page.getByRole("complementary", { name: "Carrinho" });
    await expect(carrinho.getByText("Arroz branco tipo 1 5 kg")).toBeVisible();

    // ── Leitor USB com o foco FORA da busca ───────────────────────────────
    await page.getByRole("button", { name: "Cliente" }).focus();
    await lerForaDaBusca(page, CODIGO_FEIJAO);
    await expect(carrinho.getByText("Feijão carioca 1 kg")).toBeVisible();

    // ── Código digitado errado (dígito verificador): avisa antes ──────────
    await busca.focus();
    await lerNaBusca(page, CODIGO_ERRADO);
    await expect(page.getByRole("alert").getByText("Esse código parece estar errado, confira.")).toBeVisible();
    await page.getByRole("button", { name: "Digitar de novo" }).click();
    await expect(page.getByRole("heading", { name: "Código não cadastrado" })).toBeHidden();

    // ── Código não cadastrado: cadastro rápido e já entra no carrinho ─────
    await busca.focus();
    await lerNaBusca(page, CODIGO_NOVO);
    await expect(page.getByRole("heading", { name: "Código não cadastrado" })).toBeVisible();
    await page.getByRole("button", { name: /Cadastrar produto rápido/ }).click();
    await page.getByLabel("Nome do produto").fill("Biscoito E2E 140 g");
    await page.getByLabel("Preço de venda").click();
    await page.keyboard.type("450");
    await page.getByRole("button", { name: "Cadastrar e adicionar" }).click();
    await expect(carrinho.getByText("Biscoito E2E 140 g")).toBeVisible({ timeout: 15_000 });

    // ── Atalhos com a busca vazia: + e − mudam o último item, Delete tira ─
    await busca.focus();
    await page.keyboard.press("+");
    await expect(carrinho.getByText(/^2 un ×/)).toBeVisible();
    await page.keyboard.press("-");
    await expect(carrinho.getByText(/^2 un ×/)).toBeHidden();
    await expect(busca).toHaveValue("");

    // ── Produto a quilo ───────────────────────────────────────────────────
    await page.getByRole("button", { name: /Banana prata/ }).click();
    await page.getByLabel("Peso (kg)").fill("1,250");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await expect(carrinho.getByText("Banana prata")).toBeVisible();

    // 27,90 + 8,79 + 4,50 + (1,250 × 6,99 = 8,7375 → 8,74) = 49,93
    await expect(carrinho.getByText(brl("R$ 49,93")).first()).toBeVisible();

    // ── Recarregar não perde o carrinho ───────────────────────────────────
    await page.reload();
    await expect(page.getByRole("complementary", { name: "Carrinho" }).getByText("Biscoito E2E 140 g")).toBeVisible({ timeout: 20_000 });

    // ── Pagar em dinheiro com troco ───────────────────────────────────────
    // Só teclado: F4, tecla 2 (Dinheiro), nota de R$ 100 e Enter.
    await page.keyboard.press("F4");
    await expect(page.getByRole("heading", { name: "Pagamento" })).toBeVisible();
    await page.keyboard.press("2");
    await expect(page.getByRole("radio", { name: "Dinheiro" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByLabel("Valor recebido")).toBeFocused();
    await expect(page.getByLabel("Valor em dinheiro")).toBeHidden(); // só aparece ao dividir
    // Dentro do campo, o número é valor: não troca a forma de pagamento.
    await page.keyboard.type("1");
    await expect(page.getByLabel("Valor recebido")).toHaveValue(brl("R$ 0,01"));
    await expect(page.getByRole("radio", { name: "Dinheiro" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("group", { name: "Notas recebidas" }).getByRole("button", { name: brl("R$ 100") }).click();
    await expect(page.getByRole("status").filter({ hasText: "Troco" })).toContainText(brl("R$ 50,07"));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Venda nº 1 finalizada" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(brl("Troco R$ 50,07"))).toBeVisible();
    await expect(page.getByLabel(/Cupom para bobina/)).toContainText("CUPOM NÃO FISCAL");
    await expect(page.getByRole("button", { name: /Nova venda/ })).toBeFocused();
    await page.keyboard.press("Enter"); // Enter no cupom: nova venda
    await expect(page.getByRole("heading", { name: "Venda nº 1 finalizada" })).toBeHidden();
    await expect(page.getByText("Carrinho vazio")).toBeVisible();

    // "Último cupom" mostra de novo o cupom (botão, sem tecla de função)
    await page.getByRole("button", { name: "Último cupom" }).click();
    await expect(page.getByRole("heading", { name: "Venda nº 1 finalizada" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Nova venda/ })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Venda nº 1 finalizada" })).toBeHidden();

    // F8 abre o cliente; Esc fecha sem mexer na venda
    await page.keyboard.press("F8");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    // Números digitados na busca só buscam: nada de pagamento ou atalho
    await busca.fill("");
    await busca.pressSequentially("12345");
    await expect(busca).toHaveValue("12345");
    await expect(page.getByRole("dialog")).toBeHidden();
    await busca.fill("");

    // ── Queda de internet: não perde e não duplica ────────────────────────
    await busca.fill("café");
    await busca.press("Enter");
    await page.keyboard.press("F4");
    await page.keyboard.press("1");
    await expect(page.getByRole("radio", { name: "Pix" })).toHaveAttribute("aria-checked", "true");
    await page.context().setOffline(true);
    await page.getByRole("button", { name: /Finalizar venda/ }).click();
    await expect(page.getByText("Sem conexão com o servidor.")).toBeVisible();
    await page.context().setOffline(false);

    // A internet volta, mas a resposta se perde depois que o servidor já gravou a venda.
    let perdeu = false;
    await page.route("**/*", async (route) => {
      if (!perdeu && route.request().method() === "POST" && route.request().headers()["next-action"]) {
        perdeu = true;
        await route.fetch(); // o servidor recebe e registra
        return route.abort("connectionreset"); // …e a resposta não chega na tela
      }
      return route.continue();
    });
    await page.getByRole("button", { name: /Tentar de novo/ }).click();
    await expect(page.getByText("O sistema não respondeu a tempo.")).toBeVisible({ timeout: 20_000 });
    await page.unrouteAll({ behavior: "ignoreErrors" });

    // Tentar de novo não duplica: o sistema reconhece a mesma venda.
    await page.getByRole("button", { name: /Tentar de novo/ }).click();
    await expect(page.getByRole("heading", { name: "Venda nº 2 finalizada" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Esta venda já estava registrada")).toBeVisible();
    await page.getByRole("button", { name: "Nova venda" }).click();
    const { count } = await admin.from("vendas").select("id", { count: "exact", head: true }).eq("loja_id", lojaId!);
    expect(count).toBe(2);

    // ── Fechar o caixa conferindo os totais ───────────────────────────────
    await page.goto("/caixa");
    await expect(page.getByRole("heading", { name: "Caixa aberto" })).toBeVisible({ timeout: 20_000 });
    // fundo 100,00 + dinheiro 49,93 = 149,93 esperado; Pix 18,49
    await page.getByRole("button", { name: "Fechar caixa" }).click();
    await page.getByLabel("Dinheiro contado na gaveta").click();
    await page.keyboard.type("14993");
    await expect(page.getByRole("dialog").getByText(/confere/)).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Fechar caixa" }).click();
    await expect(page.getByRole("heading", { name: "Caixa fechado" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("dialog").getByText(brl("R$ 18,49")).first()).toBeVisible(); // Pix para conferir
    await page.getByRole("button", { name: "Concluir" }).click();
    await expect(page.getByRole("heading", { name: "Histórico de fechamentos" })).toBeVisible();
    await expect(page.getByRole("cell", { name: /confere/ })).toBeVisible({ timeout: 15_000 });

    // ── Painel: o caixa fechado continua em "Caixas de hoje" e soma o dia ─
    // 49,93 (dinheiro) + 18,49 (Pix) = 68,42
    await page.goto("/painel");
    const caixasHoje = page.getByRole("list", { name: "Caixas de hoje" });
    await expect(caixasHoje.getByRole("listitem")).toHaveCount(1, { timeout: 20_000 });
    await expect(caixasHoje.getByRole("listitem")).toContainText("fechado às");
    await expect(caixasHoje.getByRole("listitem")).toContainText(brl("R$ 68,42"));
    await expect(page.getByText("Vendido hoje").locator("..")).toContainText(brl("R$ 68,42"));
    await expect(page.getByText("Nenhum caixa aberto agora.")).toBeVisible();
  } finally {
    await admin.from("lojas").delete().eq("id", lojaId!);
    await admin.auth.admin.deleteUser(userId);
  }
});
