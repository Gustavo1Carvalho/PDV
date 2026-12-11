import type { Enums } from "@/types/database";

export type FormaPagamento = Enums<"forma_pagamento">;

export const FORMAS: FormaPagamento[] = ["pix", "dinheiro", "debito", "credito", "prazo"];

export const FORMA_NOME: Record<FormaPagamento, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  debito: "Débito",
  credito: "Crédito",
  prazo: "A prazo",
};

export type TipoMovimento = Enums<"tipo_movimento">;

export const MOVIMENTO_NOME: Record<TipoMovimento, string> = {
  sangria: "Sangria",
  suprimento: "Suprimento",
  devolucao: "Devolução",
};

/** Valor com sinal: sangria e devolução saem da gaveta. */
export const valorMovimento = (tipo: TipoMovimento, valor: number) => (tipo === "suprimento" ? valor : -valor);

/** Resumo devolvido por resumo_caixa() / fechar_caixa() (valores em centavos). */
export type ResumoCaixa = {
  caixa_id: string;
  numero: number;
  fundo: number;
  vendas: number;
  total_vendido: number;
  descontos: number;
  por_forma: Record<FormaPagamento, number>;
  suprimentos: number;
  sangrias: number;
  /** dinheiro devolvido por vendas canceladas de caixas já fechados (fechamentos antigos não têm) */
  devolucoes?: number;
  /** vendas deste caixa que foram canceladas (não contam nos totais) */
  canceladas?: { vendas: number; total: number };
  /** pagamentos de fiado recebidos neste caixa (fechamentos antigos não têm) */
  recebimentos?: { quantidade: number; total: number; por_forma: Partial<Record<FormaPagamento, number>> };
  dinheiro_esperado: number;
  por_funcionario: {
    funcionario_id: string;
    nome: string;
    vendas: number;
    total: number;
    litros: number;
    abastecimentos: number;
    por_forma: Partial<Record<FormaPagamento, number>>;
  }[];
  contado?: number;
  diferenca?: number;
  /** quanto ficou na gaveta para o próximo caixa */
  deixado?: number;
};

/** Fiado recebido no caixa numa forma (entra na conferência da maquininha/Pix). */
export const recebidoNaForma = (resumo: Pick<ResumoCaixa, "recebimentos">, forma: FormaPagamento) => resumo.recebimentos?.por_forma[forma] ?? 0;

/** Notas que o cliente costuma entregar: as 3 primeiras acima do valor (ex.: R$ 47,30 → R$ 50, R$ 100, R$ 200). */
export function notasSugeridas(valor: number): number[] {
  const notas = [500, 1_000, 2_000, 5_000, 10_000, 20_000];
  return notas.filter((n) => n > valor).slice(0, 3);
}
