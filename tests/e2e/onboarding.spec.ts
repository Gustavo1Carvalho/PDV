import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Fluxo principal da Fase 1: entrar → criar loja → ver catálogo.
 * Usa o projeto Supabase de DESENVOLVIMENTO do .env.local. Cria um usuário
 * descartável pela API admin e apaga tudo no final.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

test.skip(!url || !secret, "Preencha o .env.local com o projeto Supabase de desenvolvimento para rodar os testes E2E.");

test("dono entra, cria um posto e vê o catálogo com custo", async ({ page }, info) => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const email = `e2e-${Date.now()}-${info.project.name}@balcao.test`;
  const senha = "senha-de-teste-123";
  const { data: criado, error } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome: "Teste E2E" },
  });
  expect(error).toBeNull();
  const userId = criado.user!.id;

  try {
    await page.goto("/painel");
    await expect(page).toHaveURL(/\/entrar\?next=%2Fpainel/);
    // Espera a página terminar de carregar (inclusive pré-carregamentos) antes de clicar.
    await page.waitForLoadState("networkidle");

    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(senha);
    await page.getByRole("button", { name: "Entrar" }).click();

    // Sem loja ainda → onboarding. Folga de 20 s para o login (rede até o Supabase).
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: /Boas-vindas, Teste/ })).toBeVisible();

    await page.getByRole("button", { name: "Criar minha loja" }).click();
    await expect(page.getByText("Escolha o tipo do seu negócio.")).toBeVisible();

    await page.getByText("Posto de combustível").click();
    // A mensagem do envio anterior some assim que o campo é corrigido.
    await expect(page.getByText("Escolha o tipo do seu negócio.")).toBeHidden();
    await page.getByLabel("Nome da loja").fill("Posto E2E");
    await page.getByLabel(/CNPJ/).fill("12.ABC.345/01DE-35");
    await page.getByRole("button", { name: "Criar minha loja" }).click();

    await expect(page).toHaveURL(/\/painel\?bem-vindo=1/);
    await expect(page.getByText("Sua loja está pronta.")).toBeVisible();
    await expect(page.getByText(/12 produtos de exemplo em 3 categorias/)).toBeVisible();

    await page.goto("/produtos");
    await expect(page.getByRole("cell", { name: /^Gasolina comum/ })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Custo" })).toBeVisible();
  } finally {
    const { data: membros } = await admin.from("membros").select("loja_id").eq("user_id", userId);
    const lojas = (membros ?? []).map((m) => m.loja_id);
    if (lojas.length) await admin.from("lojas").delete().in("id", lojas);
    await admin.auth.admin.deleteUser(userId);
  }
});
