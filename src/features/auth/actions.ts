"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { COOKIE_LOJA, destinoSeguro } from "@/lib/auth";
import { errosDeCampo, valoresDe, type EstadoForm } from "@/lib/forms";
import { traduzirErroAuth } from "./errors";
import { cadastrarSchema, entrarSchema, recuperarSchema, redefinirSchema } from "./schemas";

export async function entrar(_: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const parsed = entrarSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error), valores: valoresDe(fd) };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.senha });
  if (error) return { erro: traduzirErroAuth(error), valores: valoresDe(fd) };

  // Veio de um link de convite: volta para ele (é lá que a pessoa ganha a loja).
  const destino = destinoSeguro(parsed.data.next);
  if (destino.startsWith("/convite/")) redirect(destino);

  // Quem ainda não tem loja vai direto criar a sua (sem passar pelo painel,
  // que só redirecionaria para lá: economiza uma ida e volta inteira).
  const { count } = await supabase
    .from("membros")
    .select("loja_id", { count: "exact", head: true })
    .eq("user_id", data.user.id)
    .eq("ativo", true);
  if (count === 0) redirect("/onboarding");

  redirect(destino);
}

export async function cadastrar(_: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const parsed = cadastrarSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error), valores: valoresDe(fd) };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.senha,
    options: {
      data: { nome: parsed.data.nome },
      emailRedirectTo: `${publicEnv().NEXT_PUBLIC_SITE_URL}/auth/confirm?next=/onboarding`,
    },
  });
  if (error) return { erro: traduzirErroAuth(error), valores: valoresDe(fd) };

  // Confirmação de e-mail desligada (comum em desenvolvimento): já entra logado.
  if (data.session) redirect("/onboarding");

  return { ok: true, mensagem: parsed.data.email };
}

export async function recuperarSenha(_: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const parsed = recuperarSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error), valores: valoresDe(fd) };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${publicEnv().NEXT_PUBLIC_SITE_URL}/auth/confirm?next=/redefinir-senha`,
  });
  // Só mostramos erro de limite de envio; para o resto, a resposta é sempre a mesma,
  // para não revelar quais e-mails têm conta.
  if (error?.code?.startsWith("over_")) return { erro: traduzirErroAuth(error), valores: valoresDe(fd) };

  return { ok: true, mensagem: parsed.data.email };
}

export async function redefinirSenha(_: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const parsed = redefinirSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.senha });
  if (error) return { erro: traduzirErroAuth(error) };

  redirect("/painel");
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  (await cookies()).delete(COOKIE_LOJA);
  redirect("/entrar");
}
