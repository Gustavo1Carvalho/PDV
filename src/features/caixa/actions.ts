"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirLoja } from "@/lib/auth";
import { mensagemDoBanco } from "@/lib/erros";
import { errosDeCampo, type EstadoForm } from "@/lib/forms";
import type { ResumoCaixa } from "@/lib/pagamentos";
import { createClient } from "@/lib/supabase/server";

const centavos = (msg: string) => z.coerce.number({ error: msg }).int(msg).min(0, msg);

export async function abrirCaixa(_: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { loja } = await exigirLoja();
  const parsed = z.object({ fundo: centavos("Informe o fundo de troco.") }).safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.rpc("abrir_caixa", { p_loja: loja.id, p_fundo_centavos: parsed.data.fundo });
  if (error) return { erro: mensagemDoBanco(error) };

  refresh();
  return { ok: true, mensagem: "Caixa aberto." };
}

const movimentoSchema = z.object({
  caixa_id: z.uuid(),
  tipo: z.enum(["sangria", "suprimento"]),
  valor: z.coerce.number().int().positive("Informe um valor maior que zero."),
  motivo: z.string().trim().max(200, "Motivo muito longo.").optional(),
});

export async function movimentarCaixa(_: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirLoja();
  const parsed = movimentoSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.rpc("movimentar_caixa", {
    p_caixa: parsed.data.caixa_id,
    p_tipo: parsed.data.tipo,
    p_valor_centavos: parsed.data.valor,
    p_motivo: parsed.data.motivo || undefined,
  });
  if (error) return { erro: mensagemDoBanco(error) };

  refresh();
  return { ok: true, mensagem: parsed.data.tipo === "sangria" ? "Sangria registrada." : "Suprimento registrado." };
}

export type EstadoFechamento = EstadoForm & { resumo?: ResumoCaixa };

const fechamentoSchema = z.object({
  caixa_id: z.uuid(),
  contado: centavos("Informe o valor contado na gaveta."),
  deixado: centavos("Informe quanto fica na gaveta."),
  observacao: z.string().trim().max(500, "Observação muito longa.").optional(),
});

/** Fecha o caixa e devolve o resumo. A tela mostra o resultado e só depois atualiza. */
export async function fecharCaixa(_: EstadoFechamento, fd: FormData): Promise<EstadoFechamento> {
  await exigirLoja();
  const parsed = fechamentoSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { campos: errosDeCampo(parsed.error) };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fechar_caixa", {
    p_caixa: parsed.data.caixa_id,
    p_contado_centavos: parsed.data.contado,
    p_observacao: parsed.data.observacao || undefined,
    p_deixado_centavos: parsed.data.deixado,
  });
  if (error || !data) return { erro: mensagemDoBanco(error) };

  return { ok: true, resumo: data as unknown as ResumoCaixa };
}

/** Atualiza a tela depois que a pessoa viu o resultado do fechamento. */
export async function concluirFechamento() {
  refresh();
}
