"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirUsuario } from "@/lib/auth";
import { mensagemDoBanco } from "@/lib/erros";
import { createClient } from "@/lib/supabase/server";
import { AsaasErro } from "@/lib/asaas/api";
import { conferirPagamento, detalhePagamento, PagamentoErro, prepararCobranca, type DetalhePagamento } from "./pagamento.server";

export type FormaAsaas = "pix" | "boleto" | "cartao";

export type AbrirPagamento =
  | { ok: true; paga: true }
  | { ok: true; paga: false; valor: number; vencimento: string; detalhe: DetalhePagamento }
  | { ok: false; erro: string };

const entrada = z.object({ mensalidadeId: z.uuid(), forma: z.enum(["pix", "boleto", "cartao"]) });

/** Só o dono ou o gerente da loja da mensalidade (o banco confere). */
async function podePagar(mensalidadeId: string): Promise<string | null> {
  await exigirUsuario();
  const supabase = await createClient();
  const { error } = await supabase.rpc("mensalidade_para_pagar", { p_mensalidade: mensalidadeId });
  return error ? mensagemDoBanco(error, "Não foi possível conferir a mensalidade. Tente de novo.") : null;
}

/** Explica em português o que deu errado ao falar com o Asaas. */
function explicar(e: unknown): string {
  if (e instanceof PagamentoErro) return e.message;
  if (e instanceof AsaasErro) {
    console.error("[asaas]", e.status, e.codigo, e.message);
    if (e.status === 0) return "O sistema de pagamento não respondeu agora. Tente de novo em instantes.";
    return `O sistema de pagamento recusou: ${e.message}`;
  }
  console.error("[asaas] Erro ao abrir o pagamento:", e);
  return "Não foi possível abrir o pagamento agora. Tente de novo em instantes.";
}

/** Abre o pagamento da mensalidade: QR Code do Pix, linha do boleto ou página do cartão. */
export async function abrirPagamento(dados: z.input<typeof entrada>): Promise<AbrirPagamento> {
  const p = entrada.safeParse(dados);
  if (!p.success) return { ok: false, erro: "Mensalidade inválida." };
  const negado = await podePagar(p.data.mensalidadeId);
  if (negado) return { ok: false, erro: negado };
  try {
    const c = await prepararCobranca(p.data.mensalidadeId);
    if (c.paga) {
      refresh();
      return { ok: true, paga: true };
    }
    const detalhe = await detalhePagamento(c.pagamento, p.data.forma);
    return { ok: true, paga: false, valor: Math.round(c.pagamento.value * 100), vencimento: c.pagamento.dueDate, detalhe };
  } catch (e) {
    return { ok: false, erro: explicar(e) };
  }
}

/** Já foi paga? (a tela pergunta de tempos em tempos e no botão "Já paguei"). */
export async function verificarPagamento(mensalidadeId: string): Promise<{ ok: true; paga: boolean } | { ok: false; erro: string }> {
  if (!z.uuid().safeParse(mensalidadeId).success) return { ok: false, erro: "Mensalidade inválida." };
  const negado = await podePagar(mensalidadeId);
  if (negado) return { ok: false, erro: negado };
  try {
    const paga = await conferirPagamento(mensalidadeId);
    if (paga) refresh();
    return { ok: true, paga };
  } catch (e) {
    return { ok: false, erro: explicar(e) };
  }
}
