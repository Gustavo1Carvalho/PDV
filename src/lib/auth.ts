import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { nomeProprio } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { Enums, Tables } from "@/types/database";

/**
 * Camada de acesso (DAL): ÚNICO lugar que lê a sessão. Tudo que depende do
 * usuário passa por aqui. As funções usam React.cache, então ler o contexto
 * em vários componentes da mesma requisição custa uma consulta só.
 * Como leem cookies, só podem rodar dentro de <Suspense>, Server Actions ou Route Handlers.
 */

export const COOKIE_LOJA = "balcao_loja";
/** Opções do cookie da loja ativa (1 ano). */
export const COOKIE_LOJA_OPCOES = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 } as const;

export type Papel = Enums<"papel">;
const ORDEM: Record<Papel, number> = { operador: 0, gerente: 1, dono: 2 };
export const temPapel = (papel: Papel, minimo: Papel) => ORDEM[papel] >= ORDEM[minimo];

export type Usuario = { id: string; email: string };

/** Usuário logado, com o JWT verificado (getClaims), ou null. */
export const getUsuario = cache(async (): Promise<Usuario | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (error || !sub) return null;
  return { id: sub, email: String(data.claims.email ?? "") };
});

export async function exigirUsuario(): Promise<Usuario> {
  const usuario = await getUsuario();
  if (!usuario) redirect("/entrar");
  return usuario;
}

// Atenção: nada de Date.now() aqui. Com Cache Components o Next pré-renderiza
// o "App Shell" com a sessão e recusa valores instáveis como o relógio.
// A situação da assinatura (dias para vencer etc.) é calculada no banco.
export type LojaDoUsuario = Pick<Tables<"lojas">, "id" | "nome" | "segmento"> & {
  papel: Papel;
};

export type Contexto = {
  usuario: Usuario;
  nome: string;
  lojas: LojaDoUsuario[];
  loja: LojaDoUsuario | null;
};

/** Usuário + lojas em que é membro + loja ativa (cookie, ou a primeira). */
export const getContexto = cache(async (): Promise<Contexto> => {
  const usuario = await exigirUsuario();
  const supabase = await createClient();

  const [membros, perfil, cookieStore] = await Promise.all([
    supabase
      .from("membros")
      .select("papel, lojas(id, nome, segmento)")
      .eq("user_id", usuario.id)
      .eq("ativo", true),
    supabase.from("perfis").select("nome").eq("id", usuario.id).maybeSingle(),
    cookies(),
  ]);
  if (membros.error) throw new Error(`Não foi possível carregar suas lojas: ${membros.error.message}`);

  const lojas: LojaDoUsuario[] = (membros.data ?? [])
    .flatMap((m) => (m.lojas ? [{ ...m.lojas, papel: m.papel }] : []))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const preferida = cookieStore.get(COOKIE_LOJA)?.value;
  const loja = lojas.find((l) => l.id === preferida) ?? lojas[0] ?? null;

  return {
    usuario,
    nome: nomeProprio(perfil.data?.nome || usuario.email.split("@")[0]),
    lojas,
    loja,
  };
});

/** É administrador do Balcão PDV (painel do administrador)? */
export const ehAdminSaas = cache(async (): Promise<boolean> => {
  const usuario = await getUsuario();
  if (!usuario) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("eh_saas_admin");
  // Falha do banco não pode virar "não é administrador" (o admin veria "Página não encontrada").
  if (error) throw new Error(`Não foi possível conferir o acesso de administrador: ${error.message}`);
  return data === true;
});

/** Exige ser administrador do Balcão PDV; os outros não veem nem que a página existe. */
export async function exigirAdminSaas(): Promise<Usuario> {
  const usuario = await exigirUsuario();
  if (!(await ehAdminSaas())) notFound();
  return usuario;
}

/** Exige uma loja ativa; quem ainda não tem vê a tela "sem loja" (/onboarding). */
export async function exigirLoja(): Promise<Contexto & { loja: LojaDoUsuario }> {
  const ctx = await getContexto();
  if (!ctx.loja) redirect("/onboarding");
  return { ...ctx, loja: ctx.loja };
}

/** Destino de redirecionamento seguro (só caminhos internos). */
export function destinoSeguro(next: unknown, padrao = "/painel"): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return padrao;
  return next;
}
