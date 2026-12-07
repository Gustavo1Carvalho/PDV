import { nomeProprio } from "@/lib/format";
import type { FormaPagamento } from "@/lib/pagamentos";

/** Como extrato_cliente() devolve cada lançamento. */
export type LinhaExtratoBanco = {
  tipo: "venda" | "recebimento";
  id: string;
  numero: number;
  data: string;
  valor: number;
  total: number;
  forma: FormaPagamento | null;
  anulado: boolean;
  anulado_em: string | null;
  anulado_por: string | null;
  motivo: string | null;
  por: string | null;
  caixa_numero: number | null;
};

export type LancamentoExtrato = {
  tipo: "venda" | "recebimento";
  id: string;
  numero: number;
  data: string;
  /** quanto mexe na conta (a parte a prazo da venda, ou o valor recebido) */
  valor: number;
  /** venda: total da venda; recebimento: valor entregue (com troco) */
  total: number;
  forma: FormaPagamento | null;
  /** venda cancelada ou recebimento estornado: não conta */
  anulado: boolean;
  anuladoEm: string | null;
  anuladoPor: string | null;
  motivo: string | null;
  por: string;
  caixaNumero: number | null;
  /** saldo devedor logo depois deste lançamento */
  saldoDepois: number;
};

/** Efeito de um lançamento na conta: compra soma, pagamento abate, anulado não mexe. */
export const efeitoNoSaldo = (l: Pick<LinhaExtratoBanco, "tipo" | "valor" | "anulado">) => (l.anulado ? 0 : l.tipo === "venda" ? l.valor : -l.valor);

/**
 * Saldo depois de cada lançamento, do mais novo para o mais antigo, a partir
 * do saldo atual (o extrato pode não trazer o histórico inteiro).
 */
export function comSaldo(saldoAtual: number, linhas: LinhaExtratoBanco[]): LancamentoExtrato[] {
  let saldo = saldoAtual;
  return linhas.map((l) => {
    const item: LancamentoExtrato = {
      tipo: l.tipo,
      id: l.id,
      numero: l.numero,
      data: l.data,
      valor: l.valor,
      total: l.total,
      forma: l.forma,
      anulado: l.anulado,
      anuladoEm: l.anulado_em,
      anuladoPor: l.anulado_por ? nomeProprio(l.anulado_por) : null,
      motivo: l.motivo,
      por: l.por ? nomeProprio(l.por) : "—",
      caixaNumero: l.caixa_numero,
      saldoDepois: saldo,
    };
    saldo -= efeitoNoSaldo(l);
    return item;
  });
}
