export const SEGMENTOS = ["comercio", "posto", "distribuidora"] as const;
export type Segmento = (typeof SEGMENTOS)[number];

export const SEGMENTO_INFO: Record<Segmento, { nome: string; descricao: string; operadorLabel: string }> = {
  comercio: {
    nome: "Comércio",
    descricao: "Mercadinho, loja e conveniência. Código de barras, venda por quilo e fiado.",
    operadorLabel: "Operador",
  },
  posto: {
    nome: "Posto de combustível",
    descricao: "Bicos, frentistas, venda por valor ou litro e conveniência na mesma tela.",
    operadorLabel: "Frentista",
  },
  distribuidora: {
    nome: "Distribuidora de bebidas",
    descricao: "Unidade ou caixa fechada, entrega com taxa e venda a prazo.",
    operadorLabel: "Vendedor",
  },
};
