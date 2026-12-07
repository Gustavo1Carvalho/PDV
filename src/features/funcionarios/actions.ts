"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirLoja, temPapel } from "@/lib/auth";
import { errosDeCampo, type EstadoForm } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  nome: z.string().trim().min(2, "Informe o nome.").max(60, "Nome muito longo."),
  // "operador" fica só para cadastros antigos: quem opera o caixa tem acesso pela Equipe.
  funcao: z.enum(["vendedor", "frentista", "entregador"], "Escolha a função."),
});

/** Cadastra frentista/vendedor (gerente ou dono; o RLS também garante). */
export async function criarFuncionario(_: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { loja } = await exigirLoja();
  if (!temPapel(loja.papel, "gerente")) return { erro: "Só gerente ou dono pode cadastrar a equipe." };
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error), valores: { nome: String(fd.get("nome") ?? "") } };

  const supabase = await createClient();
  const { error } = await supabase.from("funcionarios").insert({ loja_id: loja.id, ...parsed.data });
  if (error) return { erro: "Não foi possível cadastrar agora." };
  refresh();
  return { ok: true, mensagem: `${parsed.data.nome} cadastrado.` };
}

export async function alternarFuncionario(id: string, ativo: boolean) {
  const { loja } = await exigirLoja();
  if (!temPapel(loja.papel, "gerente")) return;
  const supabase = await createClient();
  await supabase.from("funcionarios").update({ ativo }).eq("id", id).eq("loja_id", loja.id);
  refresh();
}
