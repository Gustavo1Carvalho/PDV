import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Etapa 3B: lista de vendas com filtros, detalhe, reimpressão (2ª via) e
 * cancelamento com motivo — estoque volta, caixa e painel deixam de contar.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");
test.describe.configure({ mode: "serial" });

const brl = (s: string) => new RegExp(s.replace(/\s/g, "\\s").replace("$", "\\$"));

async function entrar(page: Page, email: string, senha: string) {
  await page.goto("/entrar");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/painel/, { timeout: 20_000 });
}

test("vendas: lista, filtro, 2ª via e cancelamento com motivo", async ({ page }, info) => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const email = `e2e-vendas-${Date.now()}-${info.project.name}@balcao.test`;
  const senha = "senha-de-teste-123";
  const { data: criado, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome: "Dona E2E" } });
  expect(error).toBeNull();
  const dona = createClient(url!, publica!, { auth: { persistSession: false } });
  await dona.auth.signInWithPassword({ email, password: senha });
  const { data: lojaId } = await admin.rpc("_criar_loja", { p_dono: criado.user!.id, p_nome: "Mercadinho Vendas E2E", p_segmento: "comercio" });

  try {
    // Preparação: estoque contado (administrador), caixa aberto e 3 vendas pela API, como a dona.
    await admin.from("produtos").update({ estoque: 20, estoque_contado_em: new Date().toISOString() }).eq("loja_id", lojaId!);
    const { data: arroz } = await admin.from("produtos").select("id").eq("loja_id", lojaId!).eq("nome", "Arroz branco tipo 1 5 kg").single();
    const { data: caixa } = await dona.rpc("abrir_caixa", { p_loja: lojaId!, p_fundo_centavos: 10000 });
    const vender = async (qtd: number, forma: "dinheiro" | "pix" | "debito") => {
      const { data, error: e } = await dona.rpc("finalizar_venda", {
        p_venda: {
          loja_id: lojaId,
          chave: randomUUID(),
          itens: [{ produto_id: arroz!.id, quantidade: String(qtd) }],
          pagamentos: [{ forma, valor_centavos: 2790 * qtd, recebido_centavos: 2790 * qtd }],
        },
      });
      expect(e).toBeNull();
      return data as { numero: number };
    };
    const v1 = await vender(2, "dinheiro"); // R$ 55,80
    await vender(1, "pix"); // R$ 27,90
    await vender(1, "debito"); // R$ 27,90
    const estoque = async () => Number((await admin.from("produtos").select("estoque").eq("id", arroz!.id).single()).data!.estoque);
    expect(await estoque()).toBe(16);

    await entrar(page, email, senha);

    // ── Lista: 3 vendas, R$ 111,60 ───────────────────────────────────────
    await page.goto("/vendas");
    await expect(page.getByText("Vendido", { exact: true }).locator("..")).toContainText(brl("R$ 111,60"), { timeout: 20_000 });
    await expect(page.getByRole("link", { name: /^Venda nº/ })).toHaveCount(3);

    // ── Filtro por forma de pagamento ────────────────────────────────────
    await page.getByRole("combobox", { name: "Forma de pagamento" }).click();
    await page.getByRole("option", { name: "Pix" }).click();
    await expect(page).toHaveURL(/forma=pix/);
    await expect(page.getByRole("link", { name: /^Venda nº/ })).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByText("Vendido", { exact: true }).locator("..")).toContainText(brl("R$ 27,90"));
    await page.getByRole("button", { name: "Limpar filtros" }).click();
    await expect(page.getByRole("link", { name: /^Venda nº/ })).toHaveCount(3, { timeout: 15_000 });

    // ── Detalhe e 2ª via ─────────────────────────────────────────────────
    await page.getByRole("link", { name: `Venda nº ${v1.numero}` }).click();
    await expect(page.getByRole("heading", { name: `Venda nº ${v1.numero}` })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(brl("recebido R$ 55,80"))).toHaveCount(0); // sem troco, não mostra
    await page.getByRole("button", { name: "Reimprimir cupom" }).click();
    const cupom = page.getByLabel(/Cupom para bobina/);
    await expect(cupom).toContainText("2ª VIA");
    await expect(cupom).toContainText(`Venda nº ${v1.numero}`);
    await expect(cupom).not.toContainText("CANCELADA");
    await page.keyboard.press("Escape");

    // ── Cancelar com motivo ──────────────────────────────────────────────
    await page.getByRole("button", { name: "Cancelar venda" }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg.getByText(/Devolva R\$\s55,80 em dinheiro pela gaveta/)).toBeVisible();
    await expect(dlg.getByRole("button", { name: "Cancelar venda" })).toBeDisabled(); // sem motivo
    await dlg.getByRole("button", { name: "Cliente desistiu" }).click();
    await dlg.getByRole("button", { name: "Cancelar venda" }).click();
    await expect(page.getByText(`Venda nº ${v1.numero} cancelada. O estoque voltou.`)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("status").filter({ hasText: "Cancelada por Dona E2E" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Motivo: Cliente desistiu")).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancelar venda" })).toHaveCount(0);
    expect(await estoque()).toBe(18);

    // a 2ª via agora sai marcada como cancelada
    await page.getByRole("button", { name: "Reimprimir cupom" }).click();
    await expect(page.getByLabel(/Cupom para bobina/)).toContainText("*** VENDA CANCELADA ***");
    await page.keyboard.press("Escape");

    // ── Lista, caixa e painel deixam de contar ───────────────────────────
    await page.goto("/vendas");
    await expect(page.getByText("Vendido", { exact: true }).locator("..")).toContainText(brl("R$ 55,80"), { timeout: 20_000 });
    await expect(page.getByText("Canceladas", { exact: true }).locator("..")).toContainText("1");
    await expect(page.getByRole("link", { name: `Venda nº ${v1.numero}, cancelada` })).toBeVisible();

    await page.goto("/caixa");
    await expect(page.getByText("Dinheiro na gaveta (esperado)").locator("..")).toContainText(brl("R$ 100,00"), { timeout: 20_000 }); // só o fundo
    await expect(page.getByText("2 vendas · 1 cancelada")).toBeVisible();

    await page.goto("/painel");
    await expect(page.getByText("Vendido hoje").locator("..")).toContainText(brl("R$ 55,80"), { timeout: 20_000 });
    expect(caixa).toBeTruthy();
  } finally {
    await admin.from("lojas").delete().eq("id", lojaId!);
    await admin.auth.admin.deleteUser(criado.user!.id);
  }
});
