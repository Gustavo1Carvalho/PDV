import "server-only";
import { comSaldo, type LancamentoExtrato, type LinhaExtratoBanco } from "./extrato";
import { createClient } from "@/lib/supabase/server";

// ── Filtros (vêm da URL) ─────────────────────────────────────────────────────
export type SituacaoCliente = "ativos" | "devendo" | "atrasados" | "inativos";
export type FiltrosClientes = { busca: string; situacao: SituacaoCliente; pagina: number };

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function lerFiltrosClientes(params: Record<string, string | string[] | undefined>): FiltrosClientes {
  const situacao = um(params.situacao);
  const pagina = Number(um(params.pagina) ?? 0);
  return {
    busca: (um(params.busca) ?? "").trim().slice(0, 60),
    situacao: situacao === "devendo" || situacao === "atrasados" || situacao === "inativos" ? situacao : "ativos",
    pagina: Number.isInteger(pagina) && pagina > 0 ? Math.min(pagina, 1000) : 0,
  };
}

// ── Lista ────────────────────────────────────────────────────────────────────
export const CLIENTES_POR_PAGINA = 50;

export type LinhaCliente = {
  id: string;
  nome: string;
  documento: string | null;
  telefone: string | null;
  endereco: string | null;
  /** centavos; null = sem limite */
  limite: number | null;
  ativo: boolean;
  /** centavos; negativo = crédito do cliente */
  saldo: number;
  ultima_compra: string | null;
  ultimo_pagamento: string | null;
  /** com saldo: desde quando está sem pagar (AAAA-MM-DD) e há quantos dias */
  sem_pagar_desde: string | null;
  dias_sem_pagar: number | null;
};
export type ListaClientes = { clientes: number; devendo: number; atrasados: number; total_aberto: number; tem_mais: boolean; linhas: LinhaCliente[] };

export async function listarClientes(lojaId: string, f: FiltrosClientes, limite = CLIENTES_POR_PAGINA): Promise<ListaClientes> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listar_clientes", {
    p_loja: lojaId,
    p_busca: f.busca || undefined,
    p_situacao: f.situacao,
    p_limite: limite,
    p_pagina: f.pagina,
  });
  if (error || !data) throw new Error(`Não foi possível carregar os clientes: ${error?.message}`);
  return data as unknown as ListaClientes;
}

// ── Cliente e extrato ────────────────────────────────────────────────────────
export type Cliente = {
  id: string;
  nome: string;
  documento: string | null;
  telefone: string | null;
  endereco: string | null;
  observacoes: string | null;
  limite: number | null;
  ativo: boolean;
  criadoEm: string;
};

export type Extrato = { saldo: number; comprado: number; pago: number; linhas: LancamentoExtrato[] };

export async function getCliente(id: string, lojaId: string): Promise<Cliente | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("clientes")
    .select("id, nome, documento, telefone, endereco, observacoes, limite_credito_centavos, ativo, created_at")
    .eq("id", id)
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    nome: data.nome,
    documento: data.documento,
    telefone: data.telefone,
    endereco: data.endereco,
    observacoes: data.observacoes,
    limite: data.limite_credito_centavos,
    ativo: data.ativo,
    criadoEm: data.created_at,
  };
}

export async function getExtrato(clienteId: string): Promise<Extrato> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("extrato_cliente", { p_cliente: clienteId });
  if (error || !data) throw new Error(`Não foi possível carregar o extrato: ${error?.message}`);
  const e = data as unknown as { saldo: number; comprado: number; pago: number; linhas: LinhaExtratoBanco[] };
  return { saldo: e.saldo, comprado: e.comprado, pago: e.pago, linhas: comSaldo(e.saldo, e.linhas) };
}

/** Há quanto tempo o cliente está sem pagar (com saldo). */
export async function getFiadoCliente(clienteId: string): Promise<{ semPagarDesde: string | null; diasSemPagar: number | null }> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("fiado_cliente", { p_cliente: clienteId });
  const f = (data ?? {}) as { sem_pagar_desde?: string | null; dias_sem_pagar?: number | null };
  return { semPagarDesde: f.sem_pagar_desde ?? null, diasSemPagar: f.dias_sem_pagar ?? null };
}

/** Chave Pix da loja (vai na mensagem de cobrança). */
export async function getChavePix(lojaId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("lojas").select("chave_pix").eq("id", lojaId).single();
  return data?.chave_pix ?? null;
}

/** Meu caixa aberto (para receber e estornar). */
export async function getMeuCaixaAberto(lojaId: string, userId: string): Promise<{ id: string; numero: number } | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("caixas").select("id, numero").eq("loja_id", lojaId).eq("operador_id", userId).eq("status", "aberto").maybeSingle();
  return data;
}

/** Caixas abertos agora (estorno só vale enquanto o caixa do recebimento está aberto). */
export async function getCaixasAbertos(lojaId: string): Promise<{ numero: number; operadorId: string }[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("caixas").select("numero, operador_id").eq("loja_id", lojaId).eq("status", "aberto");
  return (data ?? []).map((c) => ({ numero: c.numero, operadorId: c.operador_id }));
}
