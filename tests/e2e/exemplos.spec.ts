import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Produtos de exemplo: etiqueta "exemplo", aviso com "Apagar produtos de
 * exemplo" só para dono e gerente (com confirmação) e, depois de apagar, a
 * tela vazia destacando "Importar planilha" e "Baixar modelo".
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

test.skip(!url || !secret, "Preencha o .env.local para rodar os testes E2E.");

async function entrar(page: Page, email: string, senha: string) {
  await page.goto("/entrar");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/entrar/, { timeout: 20_000 });
}

test("produtos de exemplo: etiqueta, apagar de uma vez e tela vazia com a planilha", async ({ page, browser }, info) => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const stamp = `${Date.now()}-${info.project.name}`;
  const senha = "senha-de-teste-123";
  const { data: d } = await admin.auth.admin.createUser({ email: `e2e-ex-dono-${stamp}@balcao.test`, password: senha, email_confirm: true, user_metadata: { nome: "Dona Exemplo" } });
  const { data: o } = await admin.auth.admin.createUser({ email: `e2e-ex-op-${stamp}@balcao.test`, password: senha, email_confirm: true, user_metadata: { nome: "Operador Exemplo" } });
  // Loja com o catálogo de exemplo (como no cadastro com a opção marcada).
  const { data: lojaId } = await admin.rpc("_criar_loja", { p_dono: d.user!.id, p_nome: "Mercadinho Exemplo E2E", p_segmento: "comercio", p_exemplos: true });
  await admin.from("membros").insert({ loja_id: lojaId, user_id: o.user!.id, papel: "operador" });
  const ctxOp = await browser.newContext();

  try {
    // ── Operador vê o aviso, sem o botão de apagar ──────────────────────
    const po = await ctxOp.newPage();
    await entrar(po, o.user!.email!, senha);
    await po.goto("/produtos");
    await expect(po.getByRole("region", { name: "Produtos de exemplo" })).toContainText("17 produtos de exemplo", { timeout: 20_000 });
    await expect(po.getByRole("button", { name: "Apagar produtos de exemplo" })).toHaveCount(0);

    // ── Dona: etiqueta na lista e apagar com confirmação ────────────────
    await entrar(page, d.user!.email!, senha);
    await page.goto("/produtos");
    const aviso = page.getByRole("region", { name: "Produtos de exemplo" });
    await expect(aviso).toContainText("17 produtos de exemplo", { timeout: 20_000 });
    await expect(page.getByRole("row").filter({ hasText: "Arroz branco tipo 1 5 kg" })).toContainText("exemplo");
    await expect(page.getByRole("region", { name: "Comece pelos seus produtos" })).toHaveCount(0);

    await aviso.getByRole("button", { name: "Apagar produtos de exemplo" }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg).toContainText("Os que já tiveram venda ficam na lista e só perdem a etiqueta.");
    await dlg.getByRole("button", { name: "Apagar 17 produtos" }).click();
    await expect(page.getByText("17 produtos de exemplo apagados.")).toBeVisible({ timeout: 15_000 });
    await expect(aviso).toHaveCount(0, { timeout: 15_000 });

    // ── Loja vazia: planilha em destaque ────────────────────────────────
    const comece = page.getByRole("region", { name: "Comece pelos seus produtos" });
    await expect(comece).toContainText("Traga a sua lista de produtos");
    const download = page.waitForEvent("download");
    await comece.getByRole("button", { name: "Baixar modelo" }).click();
    expect((await download).suggestedFilename()).toBe("modelo-produtos-balcao.csv");
    await comece.getByRole("link", { name: "Importar planilha" }).click();
    await expect(page).toHaveURL(/\/produtos\/importar$/, { timeout: 20_000 });

    const { count } = await admin.from("produtos").select("id", { count: "exact", head: true }).eq("loja_id", lojaId!);
    expect(count).toBe(0);
  } finally {
    await ctxOp.close();
    if (lojaId) await admin.from("lojas").delete().eq("id", lojaId);
    await admin.auth.admin.deleteUser(d.user!.id);
    await admin.auth.admin.deleteUser(o.user!.id);
  }
});
