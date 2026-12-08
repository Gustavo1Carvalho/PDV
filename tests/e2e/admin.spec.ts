import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Etapa 4B: painel do administrador. Quem não é administrador não vê o painel;
 * o administrador cadastra a loja e gera o link do dono; o dono entra pelo
 * link e vê a loja travada até a 1ª mensalidade; o administrador registra o
 * pagamento (libera), bloqueia e libera de novo, sempre com observação.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

test.skip(!url || !secret, "Preencha o .env.local para rodar os testes E2E.");

async function entrar(page: Page, email: string, senha: string, destino: RegExp) {
  await page.goto("/entrar");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(destino, { timeout: 20_000 });
}

/** Ação do painel: abre o diálogo, escreve a observação e confirma. */
async function acao(page: Page, botao: string, observacao: string, confirmar = botao) {
  await page.getByRole("button", { name: botao, exact: true }).first().click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Observação").fill(observacao);
  await dlg.getByRole("button", { name: confirmar, exact: true }).click();
  await expect(dlg).toBeHidden({ timeout: 15_000 });
}

test("painel do administrador: cadastro, link do dono, loja travada, pagamento e bloqueio", async ({ page, browser }, info) => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const stamp = `${Date.now()}-${info.project.name}`;
  const senha = "senha-de-teste-123";
  const nomeLoja = `Mercadinho Admin ${stamp.slice(-6)}`;
  const { data: adm } = await admin.auth.admin.createUser({ email: `e2e-adm-${stamp}@balcao.test`, password: senha, email_confirm: true, user_metadata: { nome: "Admin Teste" } });
  const donoEmail = `e2e-adm-dono-${stamp}@balcao.test`;
  const { data: dono } = await admin.auth.admin.createUser({ email: donoEmail, password: senha, email_confirm: true, user_metadata: { nome: "Rita Dona" } });
  await admin.from("saas_admins").insert({ user_id: adm.user!.id });
  const ctxDono = await browser.newContext();
  const hojeSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  // Um dia diferente de hoje (a 1ª mensalidade vence hoje) e a ~1 mês de distância, para a
  // 2ª ainda não ser gerada (são geradas 10 dias antes) e aparecer como "prevista".
  const [ano, mes, dia] = hojeSP.split("-").map(Number);
  const diaEscolhido = dia === 1 ? 2 : dia > 28 ? 27 : dia - 1;
  const proximaPrevista = `${String(diaEscolhido).padStart(2, "0")}/${String((mes % 12) + 1).padStart(2, "0")}/${mes === 12 ? ano + 1 : ano}`;
  let lojaId: string | undefined;

  try {
    // ── Quem não é administrador não vê o painel ────────────────────────
    const pd = await ctxDono.newPage();
    const novaVenda = pd.getByRole("banner").getByRole("link", { name: /Nova venda/ });
    await entrar(pd, donoEmail, senha, /\/onboarding/);
    await expect(pd.getByRole("heading", { name: "Rita, sua conta ainda não tem loja." })).toBeVisible();
    await pd.goto("/admin");
    await expect(pd.getByText(/could not be found|não encontrada/i)).toBeVisible({ timeout: 20_000 });
    await expect(pd.getByRole("heading", { name: "Lojas", exact: true })).toHaveCount(0);

    // ── Administrador cadastra a loja ────────────────────────────────────
    await entrar(page, adm.user!.email!, senha, /\/admin$/);
    await expect(page.getByRole("heading", { name: "Lojas", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Cadastrar loja" }).click();
    await expect(page.getByRole("heading", { name: "Cadastrar loja" })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("combobox", { name: "Tipo de loja" }).click();
    await page.getByRole("option", { name: "Comércio" }).click();
    await page.getByLabel("Nome da loja").fill(nomeLoja);
    await page.getByLabel("Nome do dono").fill("Rita Dona");
    await page.getByLabel("E-mail do dono").fill(donoEmail);
    await page.getByLabel("WhatsApp do dono").fill("11987654321");
    await page.getByLabel("CPF ou CNPJ do dono").fill("52998224725");
    await page.getByRole("combobox", { name: "Plano" }).click();
    await page.getByRole("option", { name: /^Essencial/ }).click();
    // O dia do vencimento começa igual ao de hoje (o da 1ª mensalidade); o administrador escolhe outro.
    const diaHoje = Number(hojeSP.slice(8, 10));
    if (diaHoje <= 28) await expect(page.getByRole("combobox", { name: "Dia do vencimento" })).toHaveText(`Todo dia ${diaHoje}`);
    await page.getByRole("combobox", { name: "Dia do vencimento" }).click();
    await page.getByRole("option", { name: `Todo dia ${diaEscolhido}`, exact: true }).click();
    await expect(page.getByText(`As próximas: todo dia ${diaEscolhido}.`)).toBeVisible();
    // Loja nova nasce sem produtos de exemplo (a opção vem desmarcada).
    await expect(page.getByLabel("Começar com produtos de exemplo")).not.toBeChecked();
    await page.getByRole("button", { name: "Cadastrar loja e gerar o link do dono" }).click();

    await expect(page.getByRole("heading", { name: `${nomeLoja} cadastrada` })).toBeVisible({ timeout: 20_000 });
    const link = await page.getByLabel("Link de acesso do dono").inputValue();
    const caminho = new URL(link).pathname;
    expect(caminho).toMatch(/^\/convite\/[0-9a-f]{64}$/);
    await expect(page.getByRole("link", { name: "Enviar pelo WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/5511987654321\?text=/);
    const { data: lj } = await admin.from("lojas").select("id").eq("nome", nomeLoja).single();
    lojaId = lj!.id;
    const { data: ass } = await admin.from("assinaturas").select("dia_vencimento").eq("loja_id", lojaId).single();
    expect(ass!.dia_vencimento).toBe(diaEscolhido);

    // ── Dono abre o link, entra e vê a loja travada ──────────────────────
    await pd.goto(caminho);
    await expect(pd.getByRole("heading", { name: `Sua loja ${nomeLoja} no Balcão PDV` })).toBeVisible({ timeout: 20_000 });
    await pd.getByRole("button", { name: `Aceitar e entrar na ${nomeLoja}` }).click();
    await expect(pd).toHaveURL(/\/painel/, { timeout: 20_000 });
    await expect(pd.getByRole("heading", { name: "Sua loja está quase pronta" })).toBeVisible({ timeout: 20_000 });
    await pd.getByRole("link", { name: "Ver a primeira mensalidade" }).click();
    await expect(pd.getByRole("heading", { name: "Minha assinatura" })).toBeVisible({ timeout: 20_000 });
    await expect(pd.getByRole("region", { name: "Situação" })).toContainText("Aguardando 1º pagamento");
    await expect(pd.getByRole("region", { name: "Pagar" })).toContainText("R$ 99,90");
    await expect(pd.getByRole("region", { name: "Plano" })).toContainText("1 caixa aberto por vez");
    // 1ª mensalidade no cadastro (hoje); as próximas no dia escolhido — a tela explica.
    await expect(pd.getByRole("region", { name: "Plano" })).toContainText(`1ª mensalidade: vence no cadastro, em ${hojeSP.split("-").reverse().join("/")}.`);
    await expect(pd.getByRole("region", { name: "Plano" })).toContainText(`As próximas: todo dia ${diaEscolhido}.`);
    // Loja travada: sem "Nova venda" no topo e o F2 não leva para a venda.
    await expect(novaVenda).toBeHidden();
    await pd.keyboard.press("F2");
    await expect(pd).toHaveURL(/\/assinatura$/);
    await pd.goto("/caixa");
    await expect(pd.getByRole("heading", { name: "Sua loja está quase pronta" })).toBeVisible({ timeout: 20_000 });
    await expect(novaVenda).toBeHidden();

    // ── Administrador registra o pagamento: a loja é liberada na hora ───
    await page.goto("/admin");
    await page.getByRole("link", { name: nomeLoja }).click();
    await expect(page.getByRole("heading", { name: nomeLoja })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("region", { name: "Situação" })).toContainText("Aguardando 1º pagamento");
    await acao(page, "Registrar pagamento", "Pix recebido no banco");
    await expect(page.getByRole("region", { name: "Situação" })).toContainText("Em dia", { timeout: 15_000 });
    await expect(page.getByRole("list", { name: "Histórico da loja" })).toContainText("Pix recebido no banco");
    await expect(page.getByRole("list", { name: "Histórico da loja" })).toContainText("Admin Teste");
    // Tudo pago: a próxima mensalidade aparece com data e valor, antes de a cobrança ser gerada.
    await expect(page.getByRole("region", { name: "Situação" })).toContainText(`Próxima mensalidade: ${proximaPrevista} · R$ 99,90`);

    await pd.goto("/painel");
    await expect(pd.getByRole("heading", { name: "Olá, Rita" })).toBeVisible({ timeout: 20_000 });
    await expect(novaVenda).toBeVisible();
    await pd.goto("/assinatura");
    await expect(pd.getByRole("region", { name: "Situação" })).toContainText(`Próxima mensalidade: ${proximaPrevista} · R$ 99,90`, { timeout: 20_000 });
    await expect(pd.getByText("Nenhuma mensalidade em aberto")).toHaveCount(0);
    // Sem produtos: Produtos destaca a planilha do dono.
    await pd.goto("/produtos");
    const comece = pd.getByRole("region", { name: "Comece pelos seus produtos" });
    await expect(comece).toContainText("Traga a sua lista de produtos", { timeout: 20_000 });
    await expect(comece.getByRole("link", { name: "Importar planilha" })).toBeVisible();
    await expect(comece.getByRole("button", { name: "Baixar modelo" })).toBeVisible();
    await expect(pd.getByRole("region", { name: "Produtos de exemplo" })).toHaveCount(0);
    await page.goto("/admin");
    await expect(page.getByRole("row").filter({ hasText: nomeLoja })).toContainText(`${proximaPrevista}R$ 99,90 · prevista`, { timeout: 20_000 });
    await page.getByRole("link", { name: nomeLoja }).click();
    await expect(page.getByRole("heading", { name: nomeLoja })).toBeVisible({ timeout: 20_000 });

    // ── Bloquear: a loja para; "Minha assinatura" continua aberta ────────
    await acao(page, "Bloquear a loja", "Teste de bloqueio", "Bloquear");
    await expect(page.getByRole("region", { name: "Situação" })).toContainText("Bloqueada", { timeout: 15_000 });
    await pd.goto("/vender");
    await expect(pd.getByRole("heading", { name: "Loja bloqueada" })).toBeVisible({ timeout: 20_000 });
    await expect(novaVenda).toBeHidden();
    await pd.goto("/assinatura");
    await expect(pd.getByRole("heading", { name: "Minha assinatura" })).toBeVisible({ timeout: 20_000 });

    // ── Liberar sem prazo ────────────────────────────────────────────────
    await acao(page, "Liberar a loja", "Liberado para o teste", "Liberar");
    await expect(page.getByRole("region", { name: "Situação" })).toContainText("Liberada", { timeout: 15_000 });
    await pd.goto("/painel");
    await expect(pd.getByRole("heading", { name: "Olá, Rita" })).toBeVisible({ timeout: 20_000 });

    // ── Planos: o Essencial mostra a loja nova ───────────────────────────
    await page.getByRole("link", { name: "Planos", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Planos", exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("list", { name: "Planos" }).getByRole("listitem").filter({ hasText: "Essencial" })).toContainText("R$ 99,90/mês");
  } finally {
    await ctxDono.close();
    if (lojaId) await admin.from("lojas").delete().eq("id", lojaId);
    await admin.auth.admin.deleteUser(adm.user!.id);
    await admin.auth.admin.deleteUser(dono.user!.id);
  }
});
