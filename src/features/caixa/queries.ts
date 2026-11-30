import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ResumoCaixa } from "@/lib/pagamentos";

export type CaixaAberto = { id: string; numero: number; fundo_centavos: number; aberto_em: string };

/** Caixa aberto do usuário nesta loja (ou null). */
export async function getCaixaAberto(lojaId: string, userId: string): Promise<CaixaAberto | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("caixas")
    .select("id, numero, fundo_centavos, aberto_em")
    .eq("loja_id", lojaId)
    .eq("operador_id", userId)
    .eq("status", "aberto")
    .maybeSingle();
  if (error) throw new Error(`Não foi possível carregar o caixa: ${error.message}`);
  return data;
}

export async function getResumoCaixa(caixaId: string): Promise<ResumoCaixa> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resumo_caixa", { p_caixa: caixaId });
  if (error || !data) throw new Error(`Não foi possível carregar o resumo do caixa: ${error?.message}`);
  return data as unknown as ResumoCaixa;
}

export async function getMovimentos(caixaId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("caixa_movimentos")
    .select("id, tipo, valor_centavos, motivo, created_at")
    .eq("caixa_id", caixaId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Não foi possível carregar os movimentos: ${error.message}`);
  return data ?? [];
}

/** Últimos fechamentos visíveis ao usuário (operador: os seus; gerente/dono: todos). */
export async function getFechamentos(lojaId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("caixas")
    .select("id, numero, operador_id, aberto_em, fechado_em, fundo_centavos, esperado_centavos, contado_centavos, diferenca_centavos, resumo")
    .eq("loja_id", lojaId)
    .eq("status", "fechado")
    .order("fechado_em", { ascending: false })
    .limit(30);
  if (error) throw new Error(`Não foi possível carregar os fechamentos: ${error.message}`);
  const lista = data ?? [];

  const ids = [...new Set(lista.map((c) => c.operador_id))];
  const { data: perfis } = ids.length
    ? await supabase.from("perfis").select("id, nome").in("id", ids)
    : { data: [] as { id: string; nome: string }[] };
  const nomePor = new Map((perfis ?? []).map((p) => [p.id, p.nome]));

  return lista.map((c) => ({
    ...c,
    operador: nomePor.get(c.operador_id) || "—",
    total_vendido: ((c.resumo as { total_vendido?: number } | null)?.total_vendido ?? 0) as number,
  }));
}
