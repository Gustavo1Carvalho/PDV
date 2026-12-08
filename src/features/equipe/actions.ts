"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { COOKIE_LOJA, COOKIE_LOJA_OPCOES, exigirLoja, exigirUsuario } from "@/lib/auth";
import { somenteDigitos, validarTelefone } from "@/lib/br";
import { publicEnv } from "@/lib/env";
import { mensagemDoBanco } from "@/lib/erros";
import { formatData } from "@/lib/format";
import { errosDeCampo, valoresDe, type EstadoForm } from "@/lib/forms";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { cadastrarSchema } from "@/features/auth/schemas";
import { traduzirErroAuth } from "@/features/auth/errors";
import { NOME_PAPEL } from "./papeis";

// ── Convidar ─────────────────────────────────────────────────────────────────
const conviteSchema = z.object({
  papel: z.enum(["operador", "gerente"], "Escolha o papel."),
  nome: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(60, "Nome muito longo (até 60 letras).").optional()),
  telefone: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().transform(somenteDigitos).refine(validarTelefone, "Telefone inválido. Use DDD + número.").optional(),
  ),
});

export type ConviteCriado = {
  link: string;
  /** abre o WhatsApp com a mensagem pronta (direto no contato, se tiver telefone) */
  whatsapp: string;
  mensagem: string;
  expiraEm: string;
};

export async function criarConvite(
  dados: z.input<typeof conviteSchema>,
): Promise<{ ok: true; convite: ConviteCriado } | { ok: false; erro?: string; campos?: Record<string, string> }> {
  const { loja, nome: dono } = await exigirLoja();
  const p = conviteSchema.safeParse(dados);
  if (!p.success) return { ok: false, campos: errosDeCampo(p.error) };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("criar_convite", {
    p_loja: loja.id,
    p_papel: p.data.papel,
    p_nome: p.data.nome ?? undefined,
    p_telefone: p.data.telefone ?? undefined,
  });
  if (error || !data) return { ok: false, erro: mensagemDoBanco(error, "Não foi possível criar o convite.") };
  const c = data as { id: string; token: string; expira_em: string };

  const link = `${publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/convite/${c.token}`;
  const ola = p.data.nome ? `Olá, ${p.data.nome.split(" ")[0]}!` : "Olá!";
  const mensagem =
    `${ola} ${dono} convidou você para a equipe da ${loja.nome} no Balcão PDV, como ${NOME_PAPEL[p.data.papel].toLowerCase()}.\n\n` +
    `Crie seu acesso por este link (vale até ${formatData(c.expira_em)}, uma vez só):\n${link}`;
  const destino = p.data.telefone ? `55${p.data.telefone}` : "";
  refresh();
  return {
    ok: true,
    convite: { link, mensagem, whatsapp: `https://wa.me/${destino}?text=${encodeURIComponent(mensagem)}`, expiraEm: c.expira_em },
  };
}

export async function cancelarConvite(id: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  await exigirLoja();
  if (!z.uuid().safeParse(id).success) return { ok: false, erro: "Convite não encontrado." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_convite", { p_convite: id });
  if (error) return { ok: false, erro: mensagemDoBanco(error) };
  refresh();
  return { ok: true };
}

// ── Equipe ───────────────────────────────────────────────────────────────────
const membroSchema = z.object({ userId: z.uuid(), papel: z.enum(["operador", "gerente"]), ativo: z.boolean() });

export async function alterarMembro(dados: z.input<typeof membroSchema>): Promise<{ ok: true } | { ok: false; erro: string }> {
  const { loja } = await exigirLoja();
  const p = membroSchema.safeParse(dados);
  if (!p.success) return { ok: false, erro: "Dados inválidos." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("alterar_membro", { p_loja: loja.id, p_user: p.data.userId, p_papel: p.data.papel, p_ativo: p.data.ativo });
  if (error) return { ok: false, erro: mensagemDoBanco(error) };
  refresh();
  return { ok: true };
}

// ── Aceitar (página do link) ─────────────────────────────────────────────────
const TOKEN = /^[0-9a-f]{64}$/;

/**
 * Aceita o convite com a conta logada e deixa a loja nova como ativa. Quem
 * chama abre o painel com carregamento completo (window.location).
 */
export async function aceitarConvite(token: string): Promise<{ ok: true; destino: string } | { ok: false; erro: string }> {
  await exigirUsuario();
  if (!TOKEN.test(token)) return { ok: false, erro: "Convite não encontrado. Confira o link com quem mandou." };
  const supabase = await createClient();
  const { data: lojaId, error } = await supabase.rpc("aceitar_convite", { p_token: token });
  if (error || !lojaId) return { ok: false, erro: mensagemDoBanco(error, "Não foi possível aceitar o convite agora. Tente de novo.") };
  (await cookies()).set(COOKIE_LOJA, lojaId, COOKIE_LOJA_OPCOES);
  return { ok: true, destino: "/painel" };
}

/**
 * Cria a conta a partir do convite e liga a loja NA HORA, mesmo com a
 * confirmação de e-mail ligada (antes, só na volta do link do e-mail; se essa
 * volta falhasse, a conta ficava sem loja). Para entrar, a pessoa ainda
 * confirma o e-mail; quando entra, a loja já está lá.
 */
export async function cadastrarPorConvite(_: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const token = String(fd.get("token") ?? "");
  if (!TOKEN.test(token)) return { erro: "Convite não encontrado. Confira o link com quem mandou." };
  const parsed = cadastrarSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error), valores: valoresDe(fd) };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.senha,
    options: {
      data: { nome: parsed.data.nome },
      // A loja já fica ligada aqui: confirmado o e-mail, vai direto para o painel.
      emailRedirectTo: `${publicEnv().NEXT_PUBLIC_SITE_URL}/auth/confirm?next=/painel`,
    },
  });
  if (error) return { erro: traduzirErroAuth(error), valores: valoresDe(fd) };
  if (!data.session) {
    // E-mail que já tem conta: o Supabase responde "ok" com uma conta sem identidades
    // (para não revelar quem tem conta) e não manda e-mail nenhum.
    if (!data.user?.identities?.length) {
      return { erro: "Este e-mail já tem conta no Balcão PDV. Use “Entrar e aceitar”, logo abaixo, com a senha dela.", valores: valoresDe(fd) };
    }
    const { error: e3 } = await createAdminClient().rpc("_aceitar_convite", { p_token: token, p_user: data.user.id });
    if (e3) return { erro: mensagemDoBanco(e3, "Sua conta foi criada, mas não deu para ligar a loja agora. Confirme o e-mail e abra o link de novo."), valores: valoresDe(fd) };
    return { ok: true, mensagem: parsed.data.email };
  }

  const { data: lojaId, error: e2 } = await supabase.rpc("aceitar_convite", { p_token: token });
  if (e2 || !lojaId) return { erro: mensagemDoBanco(e2, "Sua conta foi criada, mas o convite não pôde ser aceito. Abra o link de novo."), valores: valoresDe(fd) };
  (await cookies()).set(COOKIE_LOJA, lojaId, COOKIE_LOJA_OPCOES);
  return { ok: true, destino: "/painel" };
}

/** "Não é você?": sai da conta e volta para o mesmo convite. */
export async function sairParaConvite(token: string) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  (await cookies()).delete(COOKIE_LOJA);
  redirect(TOKEN.test(token) ? `/convite/${token}` : "/entrar");
}
