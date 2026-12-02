"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirLoja } from "@/lib/auth";
import { mensagemDoBanco } from "@/lib/erros";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME, type FormaPagamento } from "@/lib/pagamentos";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  vendaId: z.uuid(),
  motivo: z.string().trim().min(3, "Informe o motivo do cancelamento.").max(300, "Motivo muito longo (até 300 letras)."),
  devolverDinheiro: z.boolean(),
});

type Resposta = { ok: true; mensagem: string; lembretes: string[] } | { ok: false; erro: string };

/**
 * Cancela a venda (regras no banco: cancelar_venda). Devolve o que fazer com
 * o dinheiro, para a tela lembrar quem cancelou.
 */
export async function cancelarVenda(dados: z.input<typeof schema>): Promise<Resposta> {
  await exigirLoja();
  const p = schema.safeParse(dados);
  if (!p.success) return { ok: false, erro: p.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cancelar_venda", {
    p_venda: p.data.vendaId,
    p_motivo: p.data.motivo,
    p_devolver_dinheiro: p.data.devolverDinheiro,
  });
  if (error || !data) return { ok: false, erro: mensagemDoBanco(error) };

  const r = data as {
    numero: number;
    caixa_numero: number;
    caixa_aberto: boolean;
    dinheiro: number;
    devolvido: number;
    caixa_devolucao: number | null;
    outras_formas: Partial<Record<FormaPagamento, number>>;
  };
  const lembretes: string[] = [];
  if (r.dinheiro > 0 && r.caixa_aberto) lembretes.push(`Devolva ${formatBRL(r.dinheiro)} em dinheiro pela gaveta do caixa nº ${r.caixa_numero}.`);
  if (r.devolvido > 0) lembretes.push(`Devolução de ${formatBRL(r.devolvido)} lançada no seu caixa nº ${r.caixa_devolucao}.`);
  for (const [forma, valor] of Object.entries(r.outras_formas) as [FormaPagamento, number][]) {
    if (forma === "prazo") lembretes.push(`${formatBRL(valor)} a prazo saem da conta do cliente.`);
    else if (forma === "pix") lembretes.push(`Pix de ${formatBRL(valor)}: devolva pelo banco.`);
    else lembretes.push(`${FORMA_NOME[forma]} de ${formatBRL(valor)}: estorne na maquininha.`);
  }
  refresh();
  return { ok: true, mensagem: `Venda nº ${r.numero} cancelada. O estoque voltou.`, lembretes };
}
