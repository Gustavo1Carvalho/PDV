import "server-only";
import { deDiaAnterior, nomeProprio } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { ResumoCaixa } from "@/lib/pagamentos";

export type CaixaAberto = {
  id: string;
  numero: number;
  fundo_centavos: number;
  aberto_em: string;
  /** aberto num dia anterior: esqueceram de fechar */
  diaAnterior: boolean;
};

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
  return data ? { ...data, diaAnterior: deDiaAnterior(data.aberto_em) } : null;
}

/** Fundo sugerido: o que ficou na gaveta no último fechamento da loja (ou null). */
export async function getSugestaoFundo(lojaId: string): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sugestao_fundo", { p_loja: lojaId });
  if (error) return null; // é só uma sugestão: sem ela, o campo começa em zero
  return data === null ? null : Number(data);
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
    .select("id, numero, operador_id, aberto_em, fechado_em, esperado_centavos, contado_centavos, diferenca_centavos, observacao, resumo")
    .eq("loja_id", lojaId)
    .eq("status", "fechado")
    .order("fechado_em", { ascending: false })
    .limit(30);
  if (error) throw new Error(`Não foi possível carregar os fechamentos: ${error.message}`);
  const lista = data ?? [];

  if (!lista.length) return [];

  // Nomes dos operadores e sangrias/suprimentos de cada caixa (para o detalhe).
  const ids = [...new Set(lista.map((c) => c.operador_id))];
  const [{ data: perfis }, { data: movs }] = await Promise.all([
    supabase.from("perfis").select("id, nome").in("id", ids),
    supabase
      .from("caixa_movimentos")
      .select("id, caixa_id, tipo, valor_centavos, motivo, created_at")
      .in("caixa_id", lista.map((c) => c.id))
      .order("created_at"),
  ]);
  const nomePor = new Map((perfis ?? []).map((p) => [p.id, nomeProprio(p.nome)]));
  const movsPor = Map.groupBy(movs ?? [], (m) => m.caixa_id);

  return lista.map((c) => ({
    id: c.id,
    numero: c.numero,
    operador: nomePor.get(c.operador_id) || "—",
    aberto_em: c.aberto_em,
    fechado_em: c.fechado_em,
    esperado_centavos: c.esperado_centavos ?? 0,
    contado_centavos: c.contado_centavos ?? 0,
    diferenca_centavos: c.diferenca_centavos ?? 0,
    observacao: c.observacao,
    resumo: c.resumo as unknown as ResumoCaixa,
    movimentos: (movsPor.get(c.id) ?? []).map((m) => ({ id: m.id, tipo: m.tipo, valor_centavos: m.valor_centavos, motivo: m.motivo, created_at: m.created_at })),
  }));
}

export type Fechamento = Awaited<ReturnType<typeof getFechamentos>>[number];
