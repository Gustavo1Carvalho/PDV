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
