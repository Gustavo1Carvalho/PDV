import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Sem cadastro livre (etapa 4B): quem não tem loja fala com o Balcão PDV.
 * A loja é cadastrada pelo administrador (ver admin.spec.ts).
 * Usa o projeto Supabase de DESENVOLVIMENTO do .env.local. Cria um usuário
 * descartável pela API admin e apaga tudo no final.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

test.skip(!url || !secret, "Preencha o .env.local com o projeto Supabase de desenvolvimento para rodar os testes E2E.");

test("não há cadastro livre: a página de cadastro manda falar com o Balcão PDV", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByRole("link", { name: "Fale com a gente" }).click();
  await expect(page).toHaveURL(/\/cadastrar/);
  await expect(page.getByRole("heading", { name: "Quero usar o Balcão PDV" })).toBeVisible();
  await expect(page.getByLabel("Nome da loja")).toBeHidden();
  await expect(page.getByLabel("Senha", { exact: true })).toBeHidden();
});

test("conta sem loja entra e vê como falar com o Balcão PDV", async ({ page }, info) => {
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

    // Sem loja → onboarding, sem botão de criar loja. Folga de 20 s para o login.
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Teste, sua conta ainda não tem loja." })).toBeVisible();
    await expect(page.getByRole("button", { name: /criar/i })).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("button", { name: "Sair" })).toBeVisible();

    // O painel do administrador não existe para quem não é administrador.
    await page.goto("/admin");
    await expect(page.getByText(/could not be found|não encontrada/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Lojas", exact: true })).toHaveCount(0);
  } finally {
    await admin.auth.admin.deleteUser(userId);
  }
});
