"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { COOKIE_LOJA, exigirUsuario, getContexto } from "@/lib/auth";
import { errosDeCampo, valoresDe, type EstadoForm } from "@/lib/forms";
import { criarLojaSchema } from "./schemas";

const COOKIE_OPCOES = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 } as const;

export async function criarLoja(_: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirUsuario();
  const parsed = criarLojaSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error), valores: valoresDe(fd) };

  const supabase = await createClient();
  const { data: lojaId, error } = await supabase.rpc("criar_loja", {
    p_nome: parsed.data.nome,
    p_segmento: parsed.data.segmento,
    p_cnpj: parsed.data.cnpj,
    p_telefone: parsed.data.telefone,
  });
  if (error || !lojaId) {
    // P0001 = mensagem de negócio escrita em português na própria função SQL.
    const erro = error?.code === "P0001" ? error.message : "Não foi possível criar a loja agora. Tente de novo em instantes.";
    return { erro, valores: valoresDe(fd) };
  }

  (await cookies()).set(COOKIE_LOJA, lojaId, COOKIE_OPCOES);
  redirect("/painel?bem-vindo=1");
}

/** Troca a loja ativa (quem tem mais de uma). Só aceita lojas das quais é membro. */
export async function trocarLoja(lojaId: string) {
  const ctx = await getContexto();
  if (!ctx.lojas.some((l) => l.id === lojaId)) return;
  (await cookies()).set(COOKIE_LOJA, lojaId, COOKIE_OPCOES);
  redirect("/painel");
}
