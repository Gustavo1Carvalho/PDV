import "server-only";
import { nomeProprio } from "@/lib/format";
import type { FormaPagamento } from "@/lib/pagamentos";
import { createClient } from "@/lib/supabase/server";
import type { Enums } from "@/types/database";

type Periodo = { vendas: number; total: number; descontos: number; lucro: number; canceladas: number; total_cancelado: number };

export type ProdutoMes = {
  produto_id: string;
  nome: string;
  unidade: "UN" | "KG" | "L";
  /** na unidade base (caixa fechada já convertida em unidades) */
  quantidade: number;
  total: number;
  lucro: number;
  /** algum item vendido sem custo cadastrado: o lucro dele não é confiável */
  sem_custo: boolean;
};

export type CancelamentoMes = {
  venda_id: string;
  numero: number;
  criada_em: string;
  cancelada_em: string;
  total: number;
  motivo: string;
  por: string;
  /** a venda teve pagamento em dinheiro */
  dinheiro: boolean;
  /** cancelada mais de 30 minutos depois da venda */
  tardio: boolean;
};

export type RelatorioMes = {
  /** "2026-11" */
  mes: string;
  em_andamento: boolean;
  dias: number;
  /** último dia com dados (hoje, se o mês está em andamento) */
  ate_dia: number;
  /** mês da primeira venda da loja ("2026-09"), para o seletor */
  primeiro_mes: string | null;
  resumo: Periodo & { subtotal: number; taxas: number; custo: number };
  /** mês anterior: inteiro (mês fechado) ou até o mesmo dia e hora (mês em andamento) */
  /** dias: quantos dias o mês anterior teve (só quando o mês do relatório já fechou) */
  anterior: Periodo & { mes: string; ate: string; inteiro: boolean; dias: number | null };
  por_dia: { dia: number; vendas: number; total: number }[];
  anterior_por_dia: { dia: number; total: number }[];
  por_forma: Record<FormaPagamento, number>;
  produtos_valor: ProdutoMes[];
  produtos_quantidade: ProdutoMes[];
  sem_custo: { itens: number; total: number };
  operadores: { nome: string; vendas: number; total: number }[];
  /** vendas sem vendedor/frentista marcado (feitas direto no caixa) */
  sem_funcionario: { vendas: number; total: number };
  funcionarios: { nome: string; funcao: Enums<"funcao_funcionario">; vendas: number; total: number }[];
  combustiveis: { nome: string; litros: number; total: number }[];
  entregas: { vendas: number; total: number; taxas: number };
  fiado: { vendido: number; recebido: number; recebimentos: number; em_aberto: number; clientes_devendo: number };
  /** as 100 mais recentes + todas as "em dinheiro, 30+ min depois" */
  cancelamentos: CancelamentoMes[];
  cancel_motivos: { motivo: string; vendas: number; total: number }[];
  cancel_por: { nome: string; vendas: number; total: number }[];
};

/** Relatório do mês calculado no banco (só gerente e dono). */
export async function getRelatorioMes(lojaId: string, mes: string): Promise<RelatorioMes> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("relatorio_mes", { p_loja: lojaId, p_mes: `${mes}-01` });
  if (error || !data) throw new Error(`Não foi possível carregar o relatório: ${error?.message}`);
  const r = data as unknown as RelatorioMes;
  const pessoa = (n: string) => (n === "—" ? n : nomeProprio(n));
  const produto = (p: ProdutoMes) => ({ ...p, quantidade: Number(p.quantidade) });
  return {
    ...r,
    produtos_valor: r.produtos_valor.map(produto),
    produtos_quantidade: r.produtos_quantidade.map(produto),
    combustiveis: r.combustiveis.map((c) => ({ ...c, litros: Number(c.litros) })),
    operadores: r.operadores.map((o) => ({ ...o, nome: nomeProprio(o.nome) })),
    cancelamentos: r.cancelamentos.map((c) => ({ ...c, por: pessoa(c.por) })),
    cancel_por: r.cancel_por.map((c) => ({ ...c, nome: pessoa(c.nome) })),
  };
}

export type VendaDoMes = {
  numero: number;
  data: string;
  hora: string;
  status: "concluida" | "cancelada";
  operador: string;
  funcionario: string;
  cliente: string;
  subtotal: number;
  desconto: number;
  taxa_entrega: number;
  total: number;
  pagamentos: { forma: FormaPagamento; valor: number }[];
  motivo_cancelamento: string;
};

/** Todas as vendas do mês, para a planilha. */
export async function getVendasDoMes(lojaId: string, mes: string): Promise<VendaDoMes[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("vendas_do_mes", { p_loja: lojaId, p_mes: `${mes}-01` });
  if (error) throw new Error(`Não foi possível carregar as vendas do mês: ${error.message}`);
  return (data as unknown as VendaDoMes[]) ?? [];
}
