import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Painel do administrador → Configurações: salva de verdade no Supabase
 * (que recusa UPDATE sem WHERE — foi o erro "Não foi possível salvar.") e,
 * quando algo está errado, diz qual campo conferir.
 *
 * A configuração é uma só para o sistema todo: o teste roda só no desktop
 * (para não disputar com o tablet) e devolve os valores de antes no fim.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

test.skip(!url || !secret, "Preencha o .env.local para rodar os testes E2E.");

type Config = { carencia_dias: number; aviso_dias: number; antecedencia_dias: number; whatsapp_comercial: string | null };

test("configurações: salva dias e WhatsApp comercial e explica o campo errado", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "A configuração é única no sistema: um projeto só.");
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const lerConfig = async () =>
    (await admin.from("saas_config").select("carencia_dias, aviso_dias, antecedencia_dias, whatsapp_comercial").eq("id", true).single()).data as Config;
  const antes = await lerConfig();
  const senha = "senha-de-teste-123";
  const { data: adm } = await admin.auth.admin.createUser({
    email: `e2e-cfg-${Date.now()}@balcao.test`,
    password: senha,
    email_confirm: true,
    user_metadata: { nome: "Admin Config" },
  });
  await admin.from("saas_admins").insert({ user_id: adm.user!.id });

  try {
    await page.goto("/entrar");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("E-mail").fill(adm.user!.email!);
    await page.getByLabel("Senha", { exact: true }).fill(senha);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });
    await page.getByRole("link", { name: "Configurações" }).click();
    await expect(page.getByRole("heading", { name: "Configurações" })).toBeVisible({ timeout: 20_000 });

    const carencia = page.getByLabel("Dias até bloquear");
    const aviso = page.getByLabel("Avisar antes");
    const antecedencia = page.getByLabel("Gerar a cobrança");
    const whatsapp = page.getByLabel(/WhatsApp comercial/);
    const salvar = page.getByRole("button", { name: "Salvar" });

    // ── Campo errado: a tela diz qual é ─────────────────────────────────
    await carencia.fill("0");
    await salvar.click();
    await expect(page.getByRole("alert").filter({ hasText: "Nada foi salvo. Confira o campo “Dias até bloquear”." })).toBeVisible({ timeout: 15_000 });
    await expect(carencia).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert").filter({ hasText: "De 1 a 60 dias." })).toBeVisible();
    expect(await lerConfig()).toEqual(antes);

    // ── Os valores do teste do dono do sistema: salva de verdade ───────
    await carencia.fill("7");
    await aviso.fill("3");
    await antecedencia.fill("10");
    await whatsapp.fill("(98) 98489-2566");
    await salvar.click();
    await expect(page.getByText("Configurações salvas.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Nada foi salvo.", { exact: false })).toBeHidden();
    expect(await lerConfig()).toEqual({ carencia_dias: 7, aviso_dias: 3, antecedencia_dias: 10, whatsapp_comercial: "5598984892566" });

    // ── Recarregando, a tela mostra o que ficou salvo ──────────────────
    await page.reload();
    await expect(whatsapp).toHaveValue("(98) 98489-2566", { timeout: 20_000 });
    await expect(carencia).toHaveValue("7");
  } finally {
    await admin.from("saas_config").update(antes).eq("id", true);
    await admin.auth.admin.deleteUser(adm.user!.id);
  }
});
