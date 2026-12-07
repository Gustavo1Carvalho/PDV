"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirLoja, temPapel } from "@/lib/auth";
import { normalizarCNPJ, somenteDigitos, validarDocumento, validarTelefone } from "@/lib/br";
import { mensagemDoBanco } from "@/lib/erros";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME, type FormaPagamento } from "@/lib/pagamentos";
import { createClient } from "@/lib/supabase/server";
import type { ComprovanteRecebimento } from "@/features/venda/cupom";

const vazioParaNulo = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

const clienteSchema = z.object({
  id: z.uuid().optional(),
  nome: z.string().trim().min(2, "Informe o nome do cliente.").max(120, "Nome muito longo (até 120 letras)."),
  documento: z.preprocess(
    vazioParaNulo,
    z.string().transform(normalizarCNPJ).refine(validarDocumento, "CPF ou CNPJ inválido. Confira os números.").nullable(),
  ),
  telefone: z.preprocess(vazioParaNulo, z.string().transform(somenteDigitos).refine(validarTelefone, "Telefone inválido. Use DDD + número.").nullable()),
  endereco: z.preprocess(vazioParaNulo, z.string().trim().max(300, "Endereço muito longo (até 300 letras).").nullable()),
  observacoes: z.preprocess(vazioParaNulo, z.string().trim().max(500, "Observações muito longas (até 500 letras).").nullable()),
  /** centavos; null = sem limite. Ausente = não mexe (operador). */
  limite: z.number().int().min(0).nullable().optional(),
  ativo: z.boolean().optional(),
});

export type DadosCliente = z.input<typeof clienteSchema>;
export type ErrosCliente = Partial<Record<"nome" | "documento" | "telefone" | "endereco" | "observacoes", string>>;
type RespostaSalvar = { ok: true; id: string; nome: string; endereco: string | null; telefone: string | null } | { ok: false; erro?: string; campos?: ErrosCliente };

/** Cadastra ou altera um cliente (regras no banco: salvar_cliente). */
export async function salvarCliente(dados: DadosCliente): Promise<RespostaSalvar> {
  const { loja } = await exigirLoja();
  const p = clienteSchema.safeParse(dados);
  if (!p.success) {
    const campos: ErrosCliente = {};
    for (const i of p.error.issues) {
      const nome = i.path[0] as keyof ErrosCliente;
      campos[nome] ??= i.message;
    }
    return { ok: false, campos };
  }
  const d = p.data;
  const gerente = temPapel(loja.papel, "gerente");
  const payload: Record<string, unknown> = {
    loja_id: loja.id,
    nome: d.nome,
    documento: d.documento,
    telefone: d.telefone,
    endereco: d.endereco,
    observacoes: d.observacoes,
  };
  if (d.id) payload.id = d.id;
  // Operador não manda limite nem situação: o banco mantém o que está.
  if (gerente && d.limite !== undefined) payload.limite_credito_centavos = d.limite;
  if (gerente && d.ativo !== undefined) payload.ativo = d.ativo;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salvar_cliente", { p_cliente: payload as never });
  if (error || !data) {
    const erro = mensagemDoBanco(error, "Não foi possível salvar o cliente.");
    if (/CPF\/CNPJ|CPF ou CNPJ/.test(erro)) return { ok: false, campos: { documento: erro } };
    if (/Telefone/.test(erro)) return { ok: false, campos: { telefone: erro } };
    return { ok: false, erro };
  }
  refresh();
  return { ok: true, id: data, nome: d.nome.replace(/\s+/g, " "), endereco: d.endereco, telefone: d.telefone };
}

// ── Receber ──────────────────────────────────────────────────────────────────
const receberSchema = z.object({
  clienteId: z.uuid(),
  chave: z.uuid(),
  forma: z.enum(["pix", "dinheiro", "debito", "credito"], "Escolha como o cliente está pagando."),
  valor: z.number().int().positive("Informe um valor maior que zero."),
  recebido: z.number().int().min(0).optional(),
  observacao: z.string().trim().max(200, "Observação muito longa (até 200 letras).").optional(),
});

type RespostaReceber = { ok: true; comprovante: ComprovanteRecebimento; repetido: boolean } | { ok: false; erro: string };

/**
 * Recebe pagamento do fiado no caixa aberto de quem recebe. A chave é gerada
 * na tela: se a internet cair e a pessoa tentar de novo, não lança em dobro.
 */
export async function receberCliente(dados: z.input<typeof receberSchema>): Promise<RespostaReceber> {
  const { loja, nome } = await exigirLoja();
  const p = receberSchema.safeParse(dados);
  if (!p.success) return { ok: false, erro: p.error.issues[0].message };
  const d = p.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("receber_cliente", {
    p_recebimento: {
      loja_id: loja.id,
      chave: d.chave,
      cliente_id: d.clienteId,
      forma: d.forma,
      valor_centavos: d.valor,
      recebido_centavos: d.forma === "dinheiro" ? d.recebido || d.valor : d.valor,
      observacao: d.observacao || null,
    },
  });
  if (error || !data) return { ok: false, erro: mensagemDoBanco(error, "Não foi possível registrar o recebimento. Tente de novo.") };
  const r = data as { recebimento_id: string; numero: number; troco: number; saldo: number; caixa_numero: number; repetido: boolean };

  const { data: cli } = await supabase.from("clientes").select("nome").eq("id", d.clienteId).single();
  refresh();
  return {
    ok: true,
    repetido: r.repetido,
    comprovante: {
      numero: r.numero,
      cliente: cli?.nome ?? "",
      forma: d.forma,
      valor: d.valor,
      recebido: d.valor + r.troco,
      troco: r.troco,
      saldo: r.saldo,
      caixaNumero: r.caixa_numero,
      operador: nome,
      loja: loja.nome,
      emitidoEm: new Date().toISOString(),
    },
  };
}

// ── Estornar ─────────────────────────────────────────────────────────────────
const estornoSchema = z.object({
  recebimentoId: z.uuid(),
  motivo: z.string().trim().min(3, "Informe o motivo do estorno.").max(300, "Motivo muito longo (até 300 letras)."),
});

export async function estornarRecebimento(dados: z.input<typeof estornoSchema>): Promise<{ ok: true; mensagem: string; lembrete: string } | { ok: false; erro: string }> {
  await exigirLoja();
  const p = estornoSchema.safeParse(dados);
  if (!p.success) return { ok: false, erro: p.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("estornar_recebimento", { p_recebimento: p.data.recebimentoId, p_motivo: p.data.motivo });
  if (error || !data) return { ok: false, erro: mensagemDoBanco(error) };
  const r = data as { numero: number; forma: FormaPagamento; valor: number; caixa_numero: number; saldo: number };
  refresh();
  return {
    ok: true,
    mensagem: `Recebimento nº ${r.numero} estornado. ${formatBRL(r.valor)} voltaram para a conta do cliente.`,
    lembrete:
      r.forma === "dinheiro"
        ? `Devolva ${formatBRL(r.valor)} em dinheiro pela gaveta do caixa nº ${r.caixa_numero}.`
        : r.forma === "pix"
          ? `Pix de ${formatBRL(r.valor)}: devolva pelo banco, se o cliente pagou mesmo.`
          : `${FORMA_NOME[r.forma]} de ${formatBRL(r.valor)}: estorne na maquininha, se o cliente pagou mesmo.`,
  };
}
