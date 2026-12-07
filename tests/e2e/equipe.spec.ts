import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Etapa 3D: configurações da loja, tabela de permissões, convite pelo link
 * (pessoa com conta entra pelo link e aceita), troca de papel, desativação
 * e link que não funciona duas vezes.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");

async function preencherLogin(page: Page, email: string, senha: string) {
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test("equipe: configurações, convite pelo link, papel e desativação", async ({ page, browser }, info) => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const stamp = `${Date.now()}-${info.project.name}`;
  const senha = "senha-de-teste-123";
  const donaEmail = `e2e-eq-dona-${stamp}@balcao.test`;
  const joanaEmail = `e2e-eq-joana-${stamp}@balcao.test`;
  const { data: d } = await admin.auth.admin.createUser({ email: donaEmail, password: senha, email_confirm: true, user_metadata: { nome: "Dona Equipe" } });
  const { data: j } = await admin.auth.admin.createUser({ email: joanaEmail, password: senha, email_confirm: true, user_metadata: { nome: "Joana Teste" } });
  const dona = createClient(url!, publica!, { auth: { persistSession: false } });
  await dona.auth.signInWithPassword({ email: donaEmail, password: senha });
  const nomeLoja = `Mercadinho Equipe ${info.project.name}`;
  const { data: lojaId } = await dona.rpc("criar_loja", { p_nome: nomeLoja, p_segmento: "comercio" });
  const ctxJoana = await browser.newContext();

  try {
    await page.goto("/entrar");
    await preencherLogin(page, donaEmail, senha);
    await expect(page).toHaveURL(/\/painel/, { timeout: 20_000 });

    // ── Configurações da loja ────────────────────────────────────────────
    await page.goto("/configuracoes");
    await expect(page.getByRole("heading", { name: "O que cada papel pode fazer" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("table", { name: "O que cada papel pode fazer" })).toContainText("Dar desconto");
    // Vários formulários na mesma tela: id repetido liga o rótulo ao campo errado.
    const repetidos = await page.evaluate(() => {
      const ids = [...document.querySelectorAll<HTMLElement>("[id]")].filter((e) => e.offsetParent !== null).map((e) => e.id);
      return ids.filter((id, i) => ids.indexOf(id) !== i);
    });
    expect(repetidos).toEqual([]);
    await page.getByLabel("Desconto máximo do operador").fill("8");
    await page.getByRole("radio", { name: /Não vender/ }).click();
    await page.getByRole("button", { name: "Salvar configurações" }).click();
    await expect(page.getByText("Configurações da loja salvas.")).toBeVisible({ timeout: 15_000 });
    const { data: lj } = await admin.from("lojas").select("desconto_max_operador, venda_sem_estoque").eq("id", lojaId!).single();
    expect(Number(lj!.desconto_max_operador)).toBeCloseTo(0.08);
    expect(lj!.venda_sem_estoque).toBe("bloquear");
    // A tabela acompanha o desconto novo.
    await expect(page.getByRole("table", { name: "O que cada papel pode fazer" })).toContainText("até 8%");

    // ── Convite ──────────────────────────────────────────────────────────
    await page.getByRole("button", { name: "Convidar pessoa" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByRole("radio", { name: /Operador/ }).click();
    await dlg.getByLabel(/Nome da pessoa/).fill("Joana Teste");
    await dlg.getByLabel(/WhatsApp da pessoa/).fill("11987654321");
    await dlg.getByRole("button", { name: "Criar link do convite" }).click();
    await expect(dlg.getByRole("heading", { name: "Convite pronto" })).toBeVisible({ timeout: 15_000 });
    const link = await dlg.getByLabel("Link do convite").inputValue();
    const caminho = new URL(link).pathname;
    expect(caminho).toMatch(/^\/convite\/[0-9a-f]{64}$/);
    await expect(dlg.getByRole("link", { name: "Enviar pelo WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/5511987654321\?text=/);
    await dlg.getByRole("button", { name: "Concluir" }).click();
    await expect(page.getByRole("list", { name: "Convites pendentes" })).toContainText("Joana Teste");

    // ── Joana abre o link (já tem conta, sem loja) ───────────────────────
    const pj = await ctxJoana.newPage();
    await pj.goto(caminho);
    await expect(pj.getByRole("heading", { name: `Entrar na equipe da ${nomeLoja}` })).toBeVisible({ timeout: 20_000 });
    await expect(pj.getByText("Dona Equipe convidou você, Joana, como")).toBeVisible();
    await pj.getByRole("link", { name: "Entrar e aceitar" }).click();
    await expect(pj).toHaveURL(/\/entrar\?next=/);
    await preencherLogin(pj, joanaEmail, senha);
    // Volta para o convite (não para "criar loja"), agora logada.
    await expect(pj.getByRole("button", { name: `Aceitar e entrar na ${nomeLoja}` })).toBeVisible({ timeout: 20_000 });
    await expect(pj.getByText(joanaEmail)).toBeVisible();
    await pj.getByRole("button", { name: `Aceitar e entrar na ${nomeLoja}` }).click();
    await expect(pj).toHaveURL(/\/painel/, { timeout: 20_000 });
    const { data: m1 } = await admin.from("membros").select("papel, ativo").eq("loja_id", lojaId!).eq("user_id", j.user!.id).single();
    expect(m1).toEqual({ papel: "operador", ativo: true });

    // O mesmo link não funciona de novo.
    await pj.goto(caminho);
    await expect(pj.getByRole("heading", { name: "Este convite já foi usado" })).toBeVisible({ timeout: 20_000 });

    // ── Dona: muda o papel e desativa ────────────────────────────────────
    await page.reload();
    const equipe = page.getByRole("list", { name: "Equipe" });
    await expect(equipe).toContainText("Joana Teste", { timeout: 20_000 });
    await expect(page.getByRole("list", { name: "Convites pendentes" })).toHaveCount(0);
    await page.getByRole("combobox", { name: "Papel de Joana Teste" }).click();
    await page.getByRole("option", { name: "Gerente" }).click();
    await expect(page.getByText("Joana Teste agora é gerente.")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Desativar acesso de Joana Teste" }).click();
    await expect(page.getByText("Joana Teste não tem mais acesso à loja.")).toBeVisible({ timeout: 15_000 });
    await expect(equipe).toContainText("Sem acesso");
    const { data: m2 } = await admin.from("membros").select("papel, ativo").eq("loja_id", lojaId!).eq("user_id", j.user!.id).single();
    expect(m2).toEqual({ papel: "gerente", ativo: false });

    // ── Joana, desativada e sem outra loja: explicação antes de "criar loja" ──
    await pj.goto("/painel");
    await expect(pj.getByRole("heading", { name: `Seu acesso à ${nomeLoja} foi desativado.` })).toBeVisible({ timeout: 20_000 });
    await expect(pj.getByText("Fale com o responsável da loja.")).toBeVisible();
    await expect(pj.getByRole("main").getByRole("button", { name: "Sair" })).toBeVisible();
    await pj.getByRole("link", { name: "Quero criar minha própria loja" }).click();
    await expect(pj.getByRole("heading", { name: "Boas-vindas, Joana! Vamos montar sua loja." })).toBeVisible({ timeout: 20_000 });

    // ── Nomes só para a tela de venda: sem a função "Operador" ───────────
    await expect(page.getByRole("heading", { name: "Nomes para a tela de venda (sem acesso ao sistema)" })).toBeVisible();
    await expect(page.getByText("Quem só precisa aparecer na venda. Para dar acesso ao sistema, use Equipe.")).toBeVisible();
    await page.getByRole("combobox", { name: "Função" }).click();
    await expect(page.getByRole("option")).toHaveText(["Vendedor", "Frentista", "Entregador"]);
    await page.keyboard.press("Escape");
  } finally {
    await ctxJoana.close();
    await admin.from("lojas").delete().eq("id", lojaId!);
    await admin.auth.admin.deleteUser(d.user!.id);
    await admin.auth.admin.deleteUser(j.user!.id);
  }
});
