"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { COOKIE_LOJA, COOKIE_LOJA_OPCOES, exigirLoja, exigirUsuario, getContexto } from "@/lib/auth";
import { errosDeCampo, valoresDe, type EstadoForm } from "@/lib/forms";
import { refresh } from "next/cache";
import { configLojaSchema, criarLojaSchema } from "./schemas";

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

  (await cookies()).set(COOKIE_LOJA, lojaId, COOKIE_LOJA_OPCOES);
  // Sem redirect() aqui: gravar cookie + redirect na mesma ação deixava a
  // navegação do Next presa na tela antiga. O formulário abre o painel com
  // carregamento completo (window.location), que é simples e confiável.
  return { ok: true, destino: "/painel?bem-vindo=1" };
}

/**
 * Troca a loja ativa (quem tem mais de uma). Só aceita lojas das quais é membro.
 * Devolve true; quem chama abre o painel com carregamento completo.
 */
export async function trocarLoja(lojaId: string): Promise<boolean> {
  const ctx = await getContexto();
  if (!ctx.lojas.some((l) => l.id === lojaId)) return false;
  (await cookies()).set(COOKIE_LOJA, lojaId, COOKIE_LOJA_OPCOES);
  return true;
}

/** Dados da loja, desconto máximo do operador e venda sem estoque (só o dono). */
export async function salvarConfigLoja(_: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { loja } = await exigirLoja();
  if (loja.papel !== "dono") return { erro: "Só o dono altera as configurações da loja." };
  const parsed = configLojaSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error), valores: valoresDe(fd) };
  const d = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lojas")
    .update({
      nome: d.nome,
      cnpj: d.cnpj ?? null,
      telefone: d.telefone ?? null,
      desconto_max_operador: d.descontoMax / 100,
      venda_sem_estoque: d.vendaSemEstoque,
    })
    .eq("id", loja.id)
    .select("id");
  if (error || !data?.length) return { erro: "Não foi possível salvar agora. Tente de novo.", valores: valoresDe(fd) };
  refresh();
  return { ok: true, mensagem: "Configurações da loja salvas." };
}
