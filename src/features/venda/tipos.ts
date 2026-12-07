import type { ConfigBalanca } from "@/lib/balanca";
import type { Enums } from "@/types/database";

export type Papel = Enums<"papel">;
export type Segmento = Enums<"segmento">;

/** Produto como a tela de venda precisa (valores em centavos, quantidades em milésimos). */
export type ProdutoVenda = {
  id: string;
  nome: string;
  /** códigos de barras ativos (um produto pode ter vários) */
  codigos: string[];
  /** produto de quilo com etiqueta da balança */
  codigoBalanca: string | null;
  unidade: "UN" | "KG" | "L";
  preco: number;
  estoque: number;
  estoqueMinimo: number;
  controlaEstoque: boolean;
  /** false enquanto o estoque nunca foi contado: não mostra "sem estoque" nem avisa. */
  estoqueContado: boolean;
  combustivel: boolean;
  unidadesCaixa: number | null;
  precoCaixa: number | null;
  categoriaId: string | null;
};

export type Categoria = { id: string; nome: string };

/** Posto: um bico ligado a um tanque de um combustível. */
export type BicoVenda = {
  id: string;
  numero: number;
  produtoId: string;
  tanqueEstoque: number; // milésimos de litro
  tanqueCapacidade: number; // milésimos de litro
  tanqueMedido: boolean;
};

export type Funcionario = { id: string; nome: string; funcao: Enums<"funcao_funcionario"> };

export type ConfigVenda = {
  lojaId: string;
  segmento: Segmento;
  papel: Papel;
  vendaSemEstoque: "avisar" | "bloquear";
  descontoMaxOperador: number; // fração (0.05 = 5%)
  rotuloFuncionario: string;
  balanca: ConfigBalanca;
};

export type ClienteResumo = {
  id: string;
  nome: string;
  telefone: string | null;
  endereco: string | null;
  /** quanto deve agora (centavos; negativo = crédito) */
  saldo: number;
  /** limite para compras a prazo (centavos); null = sem limite */
  limite: number | null;
};

/** Crédito do cliente na hora de pagar a prazo. */
export type CreditoCliente = { saldo: number; limite: number | null };
