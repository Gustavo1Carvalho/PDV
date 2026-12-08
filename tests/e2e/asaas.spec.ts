import { devices, expect, test, type Browser, type BrowserContextOptions, type Locator, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { criarAsaas } from "../../src/lib/asaas/api";
import { normalizarChave } from "../../src/lib/asaas/regras";

/**
 * Etapa 4D: mensalidade paga pelo Asaas SANDBOX de verdade (sem dinheiro real).
 * 1. Pix: o dono toca em Pagar, vê o QR Code; o pagamento é simulado no
 *    sandbox e a tela confirma sozinha. A loja é liberada na hora.
 * 2. Aviso do Asaas (webhook): sem token é recusado; com token baixa a
 *    mensalidade; o mesmo aviso de novo não muda nada. O painel mostra tudo.
 * 3. Pagamento registrado à mão pelo administrador apaga a cobrança no Asaas.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const chave = normalizarChave(process.env.ASAAS_API_KEY ?? "");
const apiUrl = process.env.ASAAS_API_URL ?? "";
const token = process.env.ASAAS_WEBHOOK_TOKEN ?? "";

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");
test.skip(!chave.startsWith("$aact_hmlg_") || !apiUrl.includes("sandbox"), "Só roda com a chave do Asaas SANDBOX no .env.local.");
test.describe.configure({ mode: "serial" });

const senha = "senha-de-teste-123";
const asaasApi = criarAsaas({ apiUrl, apiKey: chave });
const criados: { usuarios: string[]; lojas: string[] } = { usuarios: [], lojas: [] };
let admin: SupabaseClient;
let adm: { id: string; email: string };
let adminLogado: SupabaseClient;

async function entrar(page: Page, email: string, destino: RegExp) {
  await page.goto("/entrar");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(destino, { timeout: 20_000 });
}

async function usuario(prefixo: string, nome: string) {
  const email = `e2e-asaas-${prefixo}-${Date.now()}@balcao.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
  expect(error).toBeNull();
  criados.usuarios.push(data.user!.id);
  return { id: data.user!.id, email };
}

/** Loja cadastrada pelo administrador (travada até a 1ª mensalidade), com a dona já dentro. */
async function lojaComDona(nome: string) {
  const dona = await usuario("dona", "Bia Dona");
  const { data: plano } = await admin.from("planos").select("id").eq("nome", "Essencial").single();
  const { data: r, error } = await adminLogado.rpc("admin_cadastrar_loja", {
    p: { nome, segmento: "comercio", dono_nome: "Bia Dona", dono_email: dona.email, dono_whatsapp: "11987654321", dono_documento: "52998224725", plano_id: plano!.id, dia_vencimento: 10 },
  });
  expect(error).toBeNull();
  const c = r as { loja_id: string; token: string };
  criados.lojas.push(c.loja_id);
  const cliente = createClient(url!, publica!, { auth: { persistSession: false } });
  await cliente.auth.signInWithPassword({ email: dona.email, password: senha });
  const { error: e2 } = await cliente.rpc("aceitar_convite", { p_token: c.token });
  expect(e2).toBeNull();
  return { lojaId: c.loja_id, dona };
}

const mensalidade = async (lojaId: string) =>
  (await admin.from("mensalidades").select("id, status, asaas_id, forma_pagamento, paga_pelo_asaas, comprovante_url").eq("loja_id", lojaId).order("vencimento").limit(1).single()).data!;

async function abrirPagar(browser: Browser, email: string, perfil: BrowserContextOptions = {}) {
  const ctx = await browser.newContext(perfil);
  const pd = await ctx.newPage();
  await entrar(pd, email, /\/painel/);
  await pd.goto("/assinatura");
  await expect(pd.getByRole("region", { name: "Situação" })).toContainText("Aguardando 1º pagamento", { timeout: 20_000 });
  await pd.getByRole("region", { name: "Pagar" }).getByRole("button", { name: "Pagar", exact: true }).click();
  const dlg = pd.getByRole("dialog");
  await expect(dlg.getByRole("heading", { name: "Pagar mensalidade" })).toBeVisible();
  await expect(dlg.getByRole("img", { name: "QR Code do Pix" })).toBeVisible({ timeout: 30_000 });
  return { ctx, pd, dlg };
}

test.beforeAll(async () => {
  admin = createClient(url!, secret!, { auth: { persistSession: false } });
  adm = await usuario("adm", "Admin Asaas");
  await admin.from("saas_admins").insert({ user_id: adm.id });
  adminLogado = createClient(url!, publica!, { auth: { persistSession: false } });
  await adminLogado.auth.signInWithPassword({ email: adm.email, password: senha });
});

test.afterAll(async () => {
  // Limpa o sandbox (clientes do Asaas) e o banco de desenvolvimento.
  for (const lojaId of criados.lojas) {
    const { data } = await admin.from("assinaturas").select("asaas_cliente_id").eq("loja_id", lojaId).maybeSingle();
    if (data?.asaas_cliente_id) await fetch(`${apiUrl}/customers/${data.asaas_cliente_id}`, { method: "DELETE", headers: { access_token: chave, "User-Agent": "BalcaoPDV" } }).catch(() => undefined);
    await admin.from("lojas").delete().eq("id", lojaId);
  }
  for (const id of criados.usuarios) await admin.auth.admin.deleteUser(id);
});

test("Pix: o dono paga pelo QR Code e a loja é liberada na hora", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "Um projeto basta (é o mesmo Asaas).");
  const { lojaId, dona } = await lojaComDona(`Mercadinho Pix ${Date.now() % 100000}`);
  const { ctx, pd, dlg } = await abrirPagar(browser, dona.email);
  try {
    await expect(dlg).toContainText("R$ 99,90");
    await expect(dlg.getByLabel("Pix copia e cola")).toContainText(/^000201/);

    // A cobrança foi criada no Asaas, ligada à mensalidade, com avisos só por e-mail.
    const m = await mensalidade(lojaId);
    expect(m.asaas_id).toMatch(/^pay_/);
    const cobranca = await asaasApi.buscarCobranca(m.asaas_id!);
    expect(cobranca).toMatchObject({ value: 99.9, externalReference: m.id, status: "PENDING", billingType: "UNDEFINED" });
    const avisos = (await (await fetch(`${apiUrl}/customers/${cobranca.customer}/notifications`, { headers: { access_token: chave, "User-Agent": "BalcaoPDV" } })).json()) as {
      data: { smsEnabledForCustomer: boolean; whatsappEnabledForCustomer: boolean; emailEnabledForCustomer: boolean }[];
    };
    expect(avisos.data.length).toBeGreaterThan(0);
    expect(avisos.data.every((a) => a.emailEnabledForCustomer && !a.smsEnabledForCustomer && !a.whatsappEnabledForCustomer)).toBe(true);

    // Simula o pagamento no sandbox: a tela confirma sozinha (sem recarregar).
    await asaasApi.confirmarNoSandbox(m.asaas_id!);
    await expect(dlg.getByRole("heading", { name: "Pagamento confirmado!" })).toBeVisible({ timeout: 30_000 });
    await dlg.getByRole("button", { name: "Fechar" }).click();

    await expect(pd.getByRole("region", { name: "Situação" })).toContainText("Em dia", { timeout: 20_000 });
    await expect(pd.getByRole("link", { name: "Comprovante" })).toHaveAttribute("href", /asaas\.com/);
    expect(await mensalidade(lojaId)).toMatchObject({ status: "paga", paga_pelo_asaas: true });

    // Loja liberada: a tela de vender pede para abrir o caixa (e não mostra mais a loja travada).
    await pd.goto("/vender");
    await expect(pd.getByRole("heading", { name: "Caixa fechado" })).toBeVisible({ timeout: 20_000 });
    await expect(pd.getByRole("heading", { name: "Sua loja está quase pronta" })).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});

/** Tudo dentro da janela (e a janela dentro da tela), sem rolar para o lado. */
async function cabeNaJanela(dlg: Locator, alvos: Locator[]) {
  const pagina = dlg.page();
  const largura = pagina.viewportSize()!.width;
  const caixa = (await dlg.boundingBox())!;
  expect(caixa.x, "janela começa dentro da tela").toBeGreaterThanOrEqual(0);
  expect(caixa.x + caixa.width, "janela termina dentro da tela").toBeLessThanOrEqual(largura + 0.5);
  for (const alvo of alvos) {
    await alvo.scrollIntoViewIfNeeded();
    await expect(alvo).toBeVisible();
    const b = (await alvo.boundingBox())!;
    const nome = (await alvo.textContent())?.slice(0, 30) || (await alvo.getAttribute("aria-label")) || (await alvo.getAttribute("alt"));
    expect(b.x, `“${nome}” começa dentro da janela`).toBeGreaterThanOrEqual(caixa.x - 0.5);
    expect(b.x + b.width, `“${nome}” termina dentro da janela`).toBeLessThanOrEqual(caixa.x + caixa.width + 0.5);
  }
  expect(await dlg.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), "nada rola para o lado dentro da janela").toBe(true);
  expect(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "a página não rola para o lado").toBe(true);
}

test("janela Pagar cabe na tela: computador, tablet e celular", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "Os aparelhos são simulados dentro do teste.");
  test.setTimeout(240_000); // 5 aparelhos, cada um com login
  const { dona } = await lojaComDona(`Mercadinho Tela ${Date.now() % 100000}`);
  const aparelhos = {
    computador: devices["Desktop Chrome"],
    "tablet-deitado": devices["iPad (gen 7) landscape"],
    "tablet-em-pe": devices["iPad (gen 7)"],
    celular: devices["Pixel 7"],
    "celular-pequeno": devices["iPhone SE"],
  };
  for (const [nome, aparelho] of Object.entries(aparelhos)) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { defaultBrowserType, ...perfil } = aparelho;
    const { ctx, pd, dlg } = await abrirPagar(browser, dona.email, perfil);
    try {
      await cabeNaJanela(dlg, [
        dlg.getByRole("tablist"),
        dlg.getByRole("img", { name: "QR Code do Pix" }),
        dlg.getByLabel("Pix copia e cola"),
        dlg.getByRole("button", { name: "Copiar código" }),
        dlg.getByRole("button", { name: "Já paguei, verificar" }),
      ]);
      // O código Pix inteiro está lá (quebrando linha), não cortado.
      expect((await dlg.getByLabel("Pix copia e cola").textContent())!.length).toBeGreaterThan(100);
      await pd.screenshot({ path: info.outputPath(`pagar-pix-${nome}.png`) });

      await dlg.getByRole("tab", { name: "Boleto" }).click();
      await expect(dlg.getByLabel("Linha digitável do boleto")).toContainText(/\d{20,}/, { timeout: 30_000 });
      await cabeNaJanela(dlg, [dlg.getByLabel("Linha digitável do boleto"), dlg.getByRole("button", { name: "Copiar linha" }), dlg.getByRole("link", { name: "Abrir boleto (PDF)" })]);
      await pd.screenshot({ path: info.outputPath(`pagar-boleto-${nome}.png`) });
    } finally {
      await ctx.close();
    }
  }
});

test("aviso do Asaas (webhook): só com o token, uma vez só, e aparece no painel", async ({ browser, page, request }, info) => {
  test.skip(info.project.name !== "desktop", "Um projeto basta (é o mesmo Asaas).");
  test.skip(token.length < 32, "Falta o ASAAS_WEBHOOK_TOKEN no .env.local.");
  const nome = `Mercadinho Aviso ${Date.now() % 100000}`;
  const { lojaId, dona } = await lojaComDona(nome);
  const { ctx, dlg } = await abrirPagar(browser, dona.email);

  // Boleto e cartão também abrem.
  await dlg.getByRole("tab", { name: "Boleto" }).click();
  await expect(dlg.getByLabel("Linha digitável do boleto")).toContainText(/\d{20,}/, { timeout: 30_000 });
  await expect(dlg.getByRole("link", { name: "Abrir boleto (PDF)" })).toHaveAttribute("href", /asaas\.com/);
  await dlg.getByRole("tab", { name: "Cartão" }).click();
  await expect(dlg.getByRole("link", { name: "Pagar com cartão" })).toHaveAttribute("href", /asaas\.com\/i\//, { timeout: 30_000 });
  await ctx.close(); // tela fechada: quem baixa agora é o aviso

  const m = await mensalidade(lojaId);
  await asaasApi.confirmarNoSandbox(m.asaas_id!);
  const evento = { id: `evt_e2e_${Date.now()}`, event: "PAYMENT_RECEIVED", payment: { id: m.asaas_id } };

  const semToken = await request.post("/api/asaas/webhook", { data: evento });
  expect(semToken.status()).toBe(401);
  const tokenErrado = await request.post("/api/asaas/webhook", { data: evento, headers: { "asaas-access-token": `${token}x` } });
  expect(tokenErrado.status()).toBe(401);
  expect((await mensalidade(lojaId)).status).toBe("aberta");

  const ok = await request.post("/api/asaas/webhook", { data: evento, headers: { "asaas-access-token": token } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toEqual({ ok: true, resultado: "baixada" });
  expect(await mensalidade(lojaId)).toMatchObject({ status: "paga", paga_pelo_asaas: true });

  const repetido = await request.post("/api/asaas/webhook", { data: evento, headers: { "asaas-access-token": token } });
  expect(await repetido.json()).toEqual({ ok: true, resultado: "repetido" });

  // Painel do administrador: Asaas conectado (sandbox) e o aviso na lista.
  await entrar(page, adm.email, /\/admin$/);
  await page.goto("/admin/configuracoes");
  const status = page.getByRole("region", { name: "Pagamentos (Asaas)" });
  await expect(status).toContainText("Sandbox (testes)", { timeout: 30_000 });
  await expect(status).toContainText("Conectado: conta aprovada.");
  await expect(status).toContainText("Chave Pix ativa");
  const avisos = page.getByRole("region", { name: "Avisos do Asaas" });
  await expect(avisos.getByRole("row").filter({ hasText: nome })).toContainText("Mensalidade paga");
});

test("pagamento registrado à mão pelo administrador apaga a cobrança no Asaas", async ({ browser, page }, info) => {
  test.skip(info.project.name !== "desktop", "Um projeto basta (é o mesmo Asaas).");
  const nome = `Mercadinho Balcão ${Date.now() % 100000}`;
  const { lojaId, dona } = await lojaComDona(nome);
  const { ctx } = await abrirPagar(browser, dona.email);
  await ctx.close();
  const antes = await mensalidade(lojaId);
  expect(antes.asaas_id).toMatch(/^pay_/);

  await entrar(page, adm.email, /\/admin$/);
  await page.goto(`/admin/lojas/${lojaId}`);
  await expect(page.getByRole("heading", { name: nome })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: "Cobrança no Asaas" })).toHaveAttribute("href", /asaas\.com\/i\//);
  await page.getByRole("button", { name: "Registrar pagamento", exact: true }).first().click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Observação").fill("Pagou em dinheiro no balcão");
  await dlg.getByRole("button", { name: "Registrar pagamento", exact: true }).click();
  await expect(dlg).toBeHidden({ timeout: 20_000 });
  await expect(page.getByRole("region", { name: "Situação" })).toContainText("Em dia", { timeout: 15_000 });

  // A cobrança do Asaas foi apagada (o dono não paga duas vezes) e o vínculo solto.
  expect((await asaasApi.buscarCobranca(antes.asaas_id!)).deleted).toBe(true);
  expect(await mensalidade(lojaId)).toMatchObject({ status: "paga", paga_pelo_asaas: false, asaas_id: null });
});
