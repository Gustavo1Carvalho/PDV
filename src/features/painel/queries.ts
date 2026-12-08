import "server-only";
import { nomeProprio } from "@/lib/format";
import type { FormaPagamento } from "@/lib/pagamentos";
import { createClient } from "@/lib/supabase/server";

export type PainelHoje = {
  /** "loja": gerente/dono veem tudo; "meu": operador vê só as próprias vendas. */
  escopo: "loja" | "meu";
  vendas: number;
  total: number;
  /** mesmo dia da semana passada, até a mesma hora */
  anterior: { vendas: number; total: number };
  por_forma: Record<FormaPagamento, number>;
  combustiveis: { nome: string; litros: number; total: number }[];
  /**
   * Caixas de hoje: os abertos e os que abriram, fecharam ou venderam hoje
   * (abertos primeiro). A soma de total_hoje é sempre igual a "total".
   */
  caixas_hoje: {
    caixa_id: string;
    numero: number;
    aberto: boolean;
    aberto_em: string;
    fechado_em: string | null;
    operador: string;
    /** ainda aberto, desde um dia anterior (esqueceram de fechar) */
    dia_anterior: boolean;
    /** vendido hoje neste caixa: a soma dos caixas confere com "Vendido hoje" */
    vendas_hoje: number;
    total_hoje: number;
    /** desde a abertura */
    vendas: number;
    total: number;
  }[];
  ultimas: { venda_id: string; numero: number; criada_em: string; total: number; itens: number; formas: FormaPagamento[] | null }[];
  /** vendas com entrega hoje (total com a taxa; taxas à parte) */
  entregas: { vendas: number; total: number; taxas: number };
  /** pagamentos de fiado recebidos hoje (operador: só os dele) */
  recebido_hoje: { quantidade: number; total: number };
  /** tudo o que os clientes devem (não só hoje); null para o operador */
  a_prazo: { total: number; clientes: number } | null;
  /** clientes há 30+ dias sem pagar (gerente/dono); null para o operador */
  fiado_atrasado: { total: number; clientes: number } | null;
  ja_vendeu: boolean;
};

/** Resumo de hoje calculado no banco (fuso de São Paulo). */
export async function getPainelHoje(lojaId: string, gerente: boolean): Promise<PainelHoje> {
  const supabase = await createClient();
  const [{ data, error }, atrasado] = await Promise.all([
    supabase.rpc("painel_hoje", { p_loja: lojaId }),
    gerente ? supabase.rpc("fiado_atrasado", { p_loja: lojaId }) : Promise.resolve({ data: null }),
  ]);
  if (error || !data) throw new Error(`Não foi possível carregar o resumo de hoje: ${error?.message}`);
  const p = data as unknown as Omit<PainelHoje, "fiado_atrasado">;
  return {
    ...p,
    fiado_atrasado: (atrasado.data as PainelHoje["fiado_atrasado"]) ?? null,
    combustiveis: p.combustiveis.map((c) => ({ ...c, litros: Number(c.litros) })),
    caixas_hoje: p.caixas_hoje.map((c) => ({ ...c, operador: c.operador ? nomeProprio(c.operador) : "—" })),
  };
}
