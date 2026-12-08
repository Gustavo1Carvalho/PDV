import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Link do dono aberto por quem JÁ tem conta e tenta criar outra com o mesmo
 * e-mail: antes, a tela dizia "confira seu e-mail" (e nenhum e-mail chegava).
 * Agora explica e leva para "Entrar e aceitar"; a loja fica ligada na hora.
 *
 * (Conta nova pelo link: o Supabase de desenvolvimento só manda e-mail para a
 * equipe do projeto, então esse caminho é testado no banco, em
 * supabase/tests/convite-cadastro.test.ts.)
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");

test("link do dono com e-mail que já tem conta: explica, entra e a loja fica ligada", async ({ page }, info) => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const stamp = `${Date.now()}-${info.project.name}`;
  const senha = "senha-de-teste-123";
  const nomeLoja = `Mercadinho Link ${stamp.slice(-6)}`;
  const { data: adm } = await admin.auth.admin.createUser({ email: `e2e-link-adm-${stamp}@balcao.test`, password: senha, email_confirm: true, user_metadata: { nome: "Admin Link" } });
  const donaEmail = `e2e-link-dona-${stamp}@balcao.test`;
  const { data: dona } = await admin.auth.admin.createUser({ email: donaEmail, password: senha, email_confirm: true, user_metadata: { nome: "Lia Dona" } });
  await admin.from("saas_admins").insert({ user_id: adm.user!.id });
  let lojaId: string | undefined;

  try {
    const adminLogado = createClient(url!, publica!, { auth: { persistSession: false } });
    await adminLogado.auth.signInWithPassword({ email: adm.user!.email!, password: senha });
    const { data: plano } = await admin.from("planos").select("id").eq("nome", "Essencial").single();
    const { data: r, error } = await adminLogado.rpc("admin_cadastrar_loja", {
      p: { nome: nomeLoja, segmento: "comercio", dono_nome: "Lia Dona", dono_email: donaEmail, dono_whatsapp: "11987654321", dono_documento: "52998224725", plano_id: plano!.id, dia_vencimento: 10 },
    });
    expect(error).toBeNull();
    const c = r as { loja_id: string; token: string };
    lojaId = c.loja_id;

    // Abre o link sem estar logada e tenta criar a conta com o e-mail que já existe.
    await page.goto(`/convite/${c.token}`);
    await expect(page.getByRole("heading", { name: `Sua loja ${nomeLoja} no Balcão PDV` })).toBeVisible({ timeout: 20_000 });
    await page.getByLabel("Seu nome").fill("Lia Dona");
    await page.getByLabel("E-mail").fill(donaEmail);
    await page.getByLabel("Crie uma senha").fill("outra-senha-123");
    await page.getByRole("button", { name: "Criar acesso e entrar" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Este e-mail já tem conta" })).toContainText("Este e-mail já tem conta no Balcão PDV. Use “Entrar e aceitar”", { timeout: 20_000 });
    await expect(page.getByText("Confira seu e-mail")).toHaveCount(0);
    // Nada foi ligado ainda (o convite continua valendo).
    expect((await admin.from("membros").select("user_id").eq("loja_id", lojaId)).data).toEqual([]);

    // "Entrar e aceitar" volta para o convite já logada e liga a loja.
    await page.getByRole("link", { name: "Entrar e aceitar" }).click();
    await page.waitForLoadState("networkidle");
    await page.getByLabel("E-mail").fill(donaEmail);
    await page.getByLabel("Senha", { exact: true }).fill(senha);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("button", { name: `Aceitar e entrar na ${nomeLoja}` })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: `Aceitar e entrar na ${nomeLoja}` }).click();
    await expect(page).toHaveURL(/\/painel/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Sua loja está quase pronta" })).toBeVisible({ timeout: 20_000 });
    expect((await admin.from("membros").select("user_id, papel").eq("loja_id", lojaId)).data).toEqual([{ user_id: dona.user!.id, papel: "dono" }]);
  } finally {
    if (lojaId) await admin.from("lojas").delete().eq("id", lojaId);
    await admin.auth.admin.deleteUser(dona.user!.id);
    await admin.auth.admin.deleteUser(adm.user!.id);
  }
});
