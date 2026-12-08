import "server-only";
import type { Enums } from "@/types/database";
import { nomeProprio } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export type Papel = Enums<"papel">;

export type Membro = {
  userId: string;
  nome: string;
  email: string;
  papel: Papel;
  ativo: boolean;
  desde: string;
  /** sou eu */
  eu: boolean;
  /** número do caixa aberto agora, se tiver */
  caixaAberto: number | null;
};

/** Pessoas com acesso à loja (gerente e dono). */
export async function listarEquipe(lojaId: string): Promise<Membro[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listar_equipe", { p_loja: lojaId });
  if (error || !data) throw new Error(`Não foi possível carregar a equipe: ${error?.message}`);
  type Linha = { user_id: string; nome: string; email: string; papel: Papel; ativo: boolean; desde: string; eu: boolean; caixa_aberto: number | null };
  return (data as unknown as Linha[]).map((m) => ({
    userId: m.user_id,
    nome: nomeProprio(m.nome),
    email: m.email,
    papel: m.papel,
    ativo: m.ativo,
    desde: m.desde,
    eu: m.eu,
    caixaAberto: m.caixa_aberto,
  }));
}

export type ConvitePendente = { id: string; nome: string | null; telefone: string | null; papel: Papel; criadoEm: string; expiraEm: string };

/** Convites esperando resposta (só o dono lê). */
export async function listarConvites(lojaId: string): Promise<ConvitePendente[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("convites")
    .select("id, nome, telefone, papel, created_at, expira_em")
    .eq("loja_id", lojaId)
    .neq("papel", "dono") // link de dono é coisa do Balcão PDV
    .is("aceito_em", null)
    .is("cancelado_em", null)
    .gt("expira_em", new Date().toISOString())
    .order("created_at", { ascending: false });
  return (data ?? []).map((c) => ({ id: c.id, nome: c.nome, telefone: c.telefone, papel: c.papel, criadoEm: c.created_at, expiraEm: c.expira_em }));
}

export type ConviteVisto = {
  loja: string;
  segmento: Enums<"segmento">;
  papel: Papel;
  nome: string | null;
  convidadoPor: string;
  expiraEm: string;
  situacao: "valido" | "expirado" | "aceito" | "cancelado";
};

/** O que o link de convite mostra (funciona sem login). */
export async function verConvite(token: string): Promise<ConviteVisto | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("ver_convite", { p_token: token });
  if (!data) return null;
  const c = data as { loja: string; segmento: Enums<"segmento">; papel: Papel; nome: string | null; convidado_por: string; expira_em: string; situacao: ConviteVisto["situacao"] };
  return { loja: c.loja, segmento: c.segmento, papel: c.papel, nome: c.nome, convidadoPor: c.papel === "dono" ? c.convidado_por : nomeProprio(c.convidado_por), expiraEm: c.expira_em, situacao: c.situacao };
}

/** Nomes das lojas em que o acesso do usuário logado foi desativado. */
export async function meusAcessosDesativados(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("meus_acessos_desativados");
  if (error) throw new Error(`Não foi possível carregar seus acessos: ${error.message}`);
  return (data as string[] | null) ?? [];
}
