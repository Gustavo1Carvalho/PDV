import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Etapa 4A: relatório do mês. Loja descartável com vendas feitas pela API:
 * a dona vê totais, cancelamento com motivo, troca de mês e baixa a planilha;
 * o operador não vê relatório.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

test.skip(!url || !secret || !publica, "Preencha o .env.local para rodar os testes E2E.");

/** Cartão do resumo pelo rótulo (só o visível: o Next guarda a página anterior escondida). */
const cartao = (page: Page, rotulo: string) =>
  page.getByRole("region", { name: "Resumo do mês" }).filter({ visible: true }).getByText(rotulo, { exact: true }).locator("..");

async function entrar(page: Page, email: string, senha: string) {
  await page.goto("/entrar");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/painel/, { timeout: 20_000 });
}

test("relatório do mês: totais, cancelamento, troca de mês e planilha; operador não vê", async ({ page, browser }, info) => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false } });
  const stamp = `${Date.now()}-${info.project.name}`;
  const senha = "senha-de-teste-123";
  const { data: d } = await admin.auth.admin.createUser({ email: `e2e-rel-dona-${stamp}@balcao.test`, password: senha, email_confirm: true, user_metadata: { nome: "Dona Relatório" } });
  const opEmail = `e2e-rel-op-${stamp}@balcao.test`;
  const { data: o } = await admin.auth.admin.createUser({ email: opEmail, password: senha, email_confirm: true, user_metadata: { nome: "Operador Relatório" } });
  const dona = createClient(url!, publica!, { auth: { persistSession: false } });
  await dona.auth.signInWithPassword({ email: d.user!.email!, password: senha });
  const { data: lojaId } = await admin.rpc("_criar_loja", { p_dono: d.user!.id, p_nome: "Mercadinho Relatório E2E", p_segmento: "comercio" });
  await admin.from("membros").insert({ loja_id: lojaId, user_id: o.user!.id, papel: "operador" });

  try {
    // 3 vendas de arroz (R$ 27,90): 2 pacotes no Pix, 1 no dinheiro; mais 1 venda cancelada com motivo.
    const { data: arroz } = await admin.from("produtos").select("id").eq("loja_id", lojaId!).eq("nome", "Arroz branco tipo 1 5 kg").single();
    await dona.rpc("abrir_caixa", { p_loja: lojaId!, p_fundo_centavos: 10000 });
    const vender = (qtd: number, forma: string) =>
      dona.rpc("finalizar_venda", {
        p_venda: { loja_id: lojaId, chave: randomUUID(), itens: [{ produto_id: arroz!.id, quantidade: String(qtd) }], pagamentos: [{ forma, valor_centavos: 2790 * qtd }] },
      });
    await vender(2, "pix");
    await vender(1, "dinheiro");
    const { data: cancelada } = await vender(1, "pix");
    const { error: eCanc } = await dona.rpc("cancelar_venda", { p_venda: (cancelada as { venda_id: string }).venda_id, p_motivo: "Lançado em duplicidade", p_devolver_dinheiro: false });
    expect(eCanc).toBeNull();

    await entrar(page, d.user!.email!, senha);
    await page.goto("/relatorios");
    await expect(page.getByRole("heading", { name: /^Relatório de / })).toBeVisible({ timeout: 20_000 });
    await expect(cartao(page, "Vendido no mês")).toContainText("R$ 83,70");
    await expect(cartao(page, "Vendas")).toContainText("2");
    await expect(cartao(page, "Vendas canceladas")).toContainText("1");
    await expect(page.getByRole("list", { name: "Vendas canceladas" })).toContainText("Lançado em duplicidade");
    await expect(page.getByRole("table", { name: "Cancelamentos por motivo" })).toContainText("Lançado em duplicidade");
    await expect(page.getByRole("table", { name: "Cancelamentos por quem cancelou" })).toContainText("Dona");
    await expect(page.getByRole("table", { name: "Os 10 produtos que mais venderam em reais" })).toContainText("Arroz branco tipo 1 5 kg");
    await expect(page.getByRole("table", { name: "Vendas por operador de caixa" })).toContainText("Dona");

    // Planilha: 3 linhas (2 concluídas + 1 cancelada), separador ";" e vírgula decimal.
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Planilha" }).click();
    const arquivo = await download;
    expect(arquivo.suggestedFilename()).toMatch(/^vendas-\d{4}-\d{2}-mercadinho-relatorio-e2e\.csv$/);
    const csv = await readFile((await arquivo.path())!, "utf8");
    const linhas = csv.replace(/^﻿/, "").trim().split("\r\n");
    expect(linhas[0]).toMatch(/^Número;Data;Hora;Situação;/);
    expect(linhas).toHaveLength(4);
    expect(csv).toContain("Pix 55,80");
    expect(csv).toMatch(/;Cancelada;.*;Lançado em duplicidade/);

    // A loja só vendeu neste mês: não há "mês anterior" no seletor. Pelo endereço, o mês aparece vazio.
    await expect(page.getByRole("button", { name: "Mês anterior" })).toBeDisabled();
    const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const [ano, mes] = hoje.split("-").map(Number);
    const anterior = mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, "0")}`;
    await page.goto(`/relatorios?mes=${anterior}`);
    await expect(page.getByText(/^Nenhuma venda em /).filter({ visible: true })).toBeVisible({ timeout: 20_000 });

    // Operador: só o aviso.
    const ctxOp = await browser.newContext();
    try {
      const op = await ctxOp.newPage();
      await entrar(op, opEmail, senha);
      await op.goto("/relatorios");
      await expect(op.getByText("Os relatórios são para gerente e dono")).toBeVisible({ timeout: 20_000 });
      const r = await op.request.get("/relatorios/planilha");
      expect(r.status()).toBe(403);
    } finally {
      await ctxOp.close();
    }
  } finally {
    await admin.from("lojas").delete().eq("id", lojaId!);
    await admin.auth.admin.deleteUser(d.user!.id);
    await admin.auth.admin.deleteUser(o.user!.id);
  }
});
