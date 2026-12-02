import "server-only";
import { diaSP, nomeProprio, somarDias } from "@/lib/format";
import { FORMAS, type FormaPagamento } from "@/lib/pagamentos";
import { createClient } from "@/lib/supabase/server";
import { getCupom } from "@/features/venda/queries";
import type { CupomDados } from "@/features/venda/cupom";

// ── Filtros (vêm da URL) ─────────────────────────────────────────────────────
export type Situacao = "concluida" | "cancelada";
export type FiltrosVendas = {
  de: string;
  ate: string;
  operador: string | null;
  forma: FormaPagamento | null;
  cliente: string | null;
  situacao: Situacao | null;
  pagina: number;
};

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Lê os filtros da URL; o que vier inválido vira o padrão (hoje, tudo). */
export function lerFiltros(params: Record<string, string | string[] | undefined>): FiltrosVendas {
  const hoje = diaSP();
  let de = um(params.de);
  let ate = um(params.ate);
  if (!de || !DIA.test(de)) de = hoje;
  if (!ate || !DIA.test(ate)) ate = de;
  if (ate < de) [de, ate] = [ate, de];
  if (de < somarDias(ate, -366)) de = somarDias(ate, -366);
  const forma = um(params.forma);
  const situacao = um(params.situacao);
  const operador = um(params.operador);
  const cliente = um(params.cliente);
  const pagina = Number(um(params.pagina) ?? 0);
  return {
    de,
    ate,
    operador: operador && UUID.test(operador) ? operador : null,
    forma: FORMAS.includes(forma as FormaPagamento) ? (forma as FormaPagamento) : null,
    cliente: cliente && UUID.test(cliente) ? cliente : null,
    situacao: situacao === "concluida" || situacao === "cancelada" ? situacao : null,
    pagina: Number.isInteger(pagina) && pagina > 0 ? Math.min(pagina, 1000) : 0,
  };
}

// ── Lista ────────────────────────────────────────────────────────────────────
export const POR_PAGINA = 50;

export type LinhaVenda = {
  venda_id: string;
  numero: number;
  criada_em: string;
  total: number;
  status: Situacao;
  entrega: boolean;
  operador: string;
  cliente: string | null;
  caixa_numero: number;
  itens: number;
  formas: FormaPagamento[];
};
export type ListaVendas = { vendas: number; total: number; canceladas: number; total_cancelado: number; tem_mais: boolean; linhas: LinhaVenda[] };

export async function listarVendas(lojaId: string, f: FiltrosVendas): Promise<ListaVendas> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listar_vendas", {
    p_loja: lojaId,
    p_de: f.de,
    p_ate: f.ate,
    p_operador: f.operador ?? undefined,
    p_forma: f.forma ?? undefined,
    p_cliente: f.cliente ?? undefined,
    p_status: f.situacao ?? undefined,
    p_limite: POR_PAGINA,
    p_pagina: f.pagina,
  });
  if (error || !data) throw new Error(`Não foi possível carregar as vendas: ${error?.message}`);
  const l = data as unknown as ListaVendas;
  return { ...l, linhas: l.linhas.map((x) => ({ ...x, operador: x.operador ? nomeProprio(x.operador) : "—" })) };
}

/** Opções dos filtros: operadores (gerente/dono) e clientes da loja. */
export async function getOpcoesFiltro(lojaId: string, veOperadores: boolean) {
  const supabase = await createClient();
  const [membros, clientes] = await Promise.all([
    veOperadores ? supabase.from("membros").select("user_id").eq("loja_id", lojaId) : Promise.resolve({ data: [] as { user_id: string }[] }),
    supabase.from("clientes").select("id, nome").eq("loja_id", lojaId).order("nome").limit(500),
  ]);
  const ids = (membros.data ?? []).map((m) => m.user_id);
  const { data: perfis } = ids.length ? await supabase.from("perfis").select("id, nome").in("id", ids) : { data: [] };
  return {
    operadores: (perfis ?? [])
      .map((p) => ({ id: p.id, nome: p.nome ? nomeProprio(p.nome) : "—" }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    clientes: (clientes.data ?? []).map((c) => ({ id: c.id, nome: c.nome })),
  };
}

// ── Detalhe ──────────────────────────────────────────────────────────────────
export type VendaDetalhe = {
  id: string;
  numero: number;
  status: Situacao;
  cupom: CupomDados;
  caixa: { numero: number; aberto: boolean };
  cancelamento: { em: string; por: string; motivo: string } | null;
  entrega: boolean;
  /** parte paga em dinheiro (a que pode precisar de devolução) */
  dinheiro: number;
  /** pode cancelar? Se não, o motivo (para explicar na tela) */
  podeCancelar: boolean;
  porQueNao: string | null;
  /** caixa aberto de quem está vendo (para a devolução de venda de caixa fechado) */
  meuCaixa: { numero: number; dinheiro: number } | null;
};

/**
 * Detalhe de uma venda da loja. Operador só vê as próprias.
 * null se não existe, é de outra loja ou o operador não pode ver.
 */
export async function getVendaDetalhe(
  vendaId: string,
  ctx: { lojaId: string; userId: string; gerente: boolean; rotuloFuncionario: string },
): Promise<VendaDetalhe | null> {
  if (!UUID.test(vendaId)) return null;
  const supabase = await createClient();
  const { data: v } = await supabase
    .from("vendas")
    .select("id, numero, status, operador_id, entrega, cancelada_em, cancelada_por, motivo_cancelamento, caixas(numero, status)")
    .eq("id", vendaId)
    .eq("loja_id", ctx.lojaId)
    .maybeSingle();
  if (!v || (!ctx.gerente && v.operador_id !== ctx.userId)) return null;

  const [cupom, pagamentos, cancelador] = await Promise.all([
    getCupom(v.id, ctx.rotuloFuncionario),
    supabase.from("venda_pagamentos").select("forma, valor_centavos").eq("venda_id", v.id),
    v.cancelada_por ? supabase.from("perfis").select("nome").eq("id", v.cancelada_por).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const caixaAberto = v.caixas?.status === "aberto";
  const dinheiro = (pagamentos.data ?? []).filter((p) => p.forma === "dinheiro").reduce((s, p) => s + p.valor_centavos, 0);
  const cancelamento =
    v.status === "cancelada" && v.cancelada_em
      ? { em: v.cancelada_em, por: cancelador.data?.nome ? nomeProprio(cancelador.data.nome) : "—", motivo: v.motivo_cancelamento ?? "" }
      : null;

  // mesma regra do banco (cancelar_venda)
  let porQueNao: string | null = null;
  if (v.status === "cancelada") porQueNao = "Venda já cancelada.";
  else if (!ctx.gerente && !caixaAberto) porQueNao = "O caixa desta venda já foi fechado. Só gerente ou dono cancela.";

  let meuCaixa: VendaDetalhe["meuCaixa"] = null;
  if (!porQueNao && !caixaAberto && dinheiro > 0) {
    const { data: c } = await supabase
      .from("caixas")
      .select("id, numero")
      .eq("loja_id", ctx.lojaId)
      .eq("operador_id", ctx.userId)
      .eq("status", "aberto")
      .maybeSingle();
    if (c) {
      const { data: r } = await supabase.rpc("resumo_caixa", { p_caixa: c.id });
      meuCaixa = { numero: c.numero, dinheiro: Number((r as { dinheiro_esperado?: number } | null)?.dinheiro_esperado ?? 0) };
    }
  }

  return {
    id: v.id,
    numero: v.numero,
    status: v.status,
    cupom: { ...cupom, segundaVia: true, cancelamento },
    caixa: { numero: v.caixas?.numero ?? 0, aberto: caixaAberto },
    cancelamento,
    entrega: v.entrega,
    dinheiro,
    podeCancelar: porQueNao === null,
    porQueNao,
    meuCaixa,
  };
}
