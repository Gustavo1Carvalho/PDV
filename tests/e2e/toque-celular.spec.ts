import { expect, test, devices } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Celular de verdade: tela pequena, toque (hasTouch/isMobile, `tap()`) e
 * endereço http da rede (ex.: http://192.168.1.45:3000), que NÃO é contexto
 * seguro, então o navegador não tem `crypto.randomUUID`. Foi isso que fazia o
 * toque no produto não entrar no carrinho, sem aviso nenhum.
 *
 * O teste roda em localhost (para o login funcionar igual), mas apaga o
 * `crypto.randomUUID` antes de a página carregar: fica igual ao celular.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { defaultBrowserType, ...pixel } = devices["Pixel 7"];
test.use({ ...pixel });

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");

const brl = (s: string) => new RegExp(s.replace(/\s/g, "\\s").replace("$", "\\$"));

test("celular em http: tocar no produto coloca no carrinho", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Um celular basta (o perfil é o mesmo nos dois projetos).");

  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const email = `e2e-toque-${Date.now()}@balcao.test`;
  const senha = "senha-de-teste-123";
  const { data: criado, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome: "Dona Toque E2E" } });
  expect(error).toBeNull();
  const dona = createClient(url!, publica!, { auth: { persistSession: false } });
  await dona.auth.signInWithPassword({ email, password: senha });
  const { data: lojaId } = await admin.rpc("_criar_loja", { p_dono: criado.user!.id, p_nome: "Mercadinho Toque E2E", p_segmento: "comercio" });

  // Igual ao celular na rede: sem crypto.randomUUID (só existe em https/localhost).
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined, configurable: true });
  });
  const errosNaTela: string[] = [];
  page.on("pageerror", (e) => errosNaTela.push(e.message));

  try {
    await admin.from("produtos").update({ estoque: 20, estoque_contado_em: new Date().toISOString() }).eq("loja_id", lojaId!);
    await dona.rpc("abrir_caixa", { p_loja: lojaId!, p_fundo_centavos: 10000 });

    await page.goto("/entrar");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(senha);
    await page.getByRole("button", { name: "Entrar" }).tap();
    await expect(page).toHaveURL(/\/painel/, { timeout: 20_000 });

    await page.goto("/vender");
    await expect(page.getByLabel("Buscar produto ou ler código de barras")).toBeVisible({ timeout: 20_000 });
    expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe("undefined");

    // Toque no cartão do produto (não clique de mouse).
    await page.getByRole("button", { name: /^Arroz branco tipo 1 5 kg,/ }).tap();
    const barra = page.getByRole("link", { name: /ver carrinho/ });
    await expect(barra).toBeVisible();
    await expect(barra).toContainText("1 item");
    await expect(barra).toContainText(brl("R$ 27,90"));

    // Mais um toque no mesmo e um em outro produto.
    await page.getByRole("button", { name: /^Arroz branco tipo 1 5 kg,/ }).tap();
    await page.getByRole("button", { name: /^Feijão carioca 1 kg,/ }).tap();
    await expect(barra).toContainText("2 itens");
    const carrinho = page.getByRole("complementary", { name: "Carrinho" });
    await expect(carrinho.getByText("Arroz branco tipo 1 5 kg")).toBeAttached();
    await expect(carrinho.getByText("Feijão carioca 1 kg")).toBeAttached();

    // "ver carrinho" leva até o carrinho, abaixo dos produtos na tela pequena.
    await barra.tap();
    await expect(carrinho.getByText("Feijão carioca 1 kg")).toBeInViewport();

    expect(errosNaTela).toEqual([]);
  } finally {
    await admin.from("lojas").delete().eq("id", lojaId!);
    await admin.auth.admin.deleteUser(criado.user!.id);
  }
});
