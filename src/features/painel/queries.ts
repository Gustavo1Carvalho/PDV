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
  caixas_abertos: { caixa_id: string; numero: number; aberto_em: string; operador: string; vendas: number; total: number }[];
  ultimas: { venda_id: string; numero: number; criada_em: string; total: number; itens: number; formas: FormaPagamento[] | null }[];
  ja_vendeu: boolean;
};

/** Resumo de hoje calculado no banco (fuso de São Paulo). */
export async function getPainelHoje(lojaId: string): Promise<PainelHoje> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("painel_hoje", { p_loja: lojaId });
  if (error || !data) throw new Error(`Não foi possível carregar o resumo de hoje: ${error?.message}`);
  const p = data as unknown as PainelHoje;
  return {
    ...p,
    combustiveis: p.combustiveis.map((c) => ({ ...c, litros: Number(c.litros) })),
    caixas_abertos: p.caixas_abertos.map((c) => ({ ...c, operador: c.operador ? nomeProprio(c.operador) : "—" })),
  };
}
