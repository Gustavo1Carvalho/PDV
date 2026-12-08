import { FORMA_NOME, type FormaPagamento } from "@/lib/pagamentos";

/** "2026-11" → "2026-12" (n = 1) ou "2026-10" (n = −1). */
export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/**
 * Mês pedido na URL (?mes=2026-11), se for válido e não estiver no futuro;
 * senão, o mês atual. `atual` vem do fuso de São Paulo.
 */
export function mesDaUrl(param: unknown, atual: string): string {
  if (typeof param !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(param)) return atual;
  return param > atual ? atual : param;
}

/** Meses para o seletor, do mais recente ao mais antigo (no máximo 36). */
export function mesesDisponiveis(primeiro: string | null, atual: string): string[] {
  const inicio = primeiro && primeiro < atual ? primeiro : atual;
  const lista: string[] = [];
  for (let m = atual; m >= inicio && lista.length < 36; m = somarMeses(m, -1)) lista.push(m);
  return lista;
}

/**
 * Acumulado dia a dia: este mês (até o último dia com dados) contra o mês
 * anterior inteiro. Eixo pelo maior dos dois meses.
 */
export function acumulado(
  porDia: { dia: number; total: number }[],
  anteriorPorDia: { dia: number; total: number }[],
): { dia: number; atual: number | null; anterior: number | null }[] {
  const dias = Math.max(porDia.length, anteriorPorDia.length);
  const linhas = [];
  let a = 0;
  let b = 0;
  for (let d = 1; d <= dias; d++) {
    const atual = porDia[d - 1];
    const ant = anteriorPorDia[d - 1];
    if (atual) a += atual.total;
    if (ant) b += ant.total;
    linhas.push({ dia: d, atual: atual ? a : null, anterior: ant ? b : null });
  }
  return linhas;
}

// ── Planilha (CSV) ────────────────────────────────────────────────────────────

export type LinhaPlanilha = {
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

/** Centavos como número de planilha brasileira: 123456 → "1234,56"; −5 → "-0,05". */
export function decimalBR(centavos: number): string {
  const sinal = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  return `${sinal}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** Campo de CSV com ";": aspas quando precisa; fórmula no começo vira texto (evita injeção). */
function campo(v: string | number): string {
  let s = String(v);
  const numero = /^-?\d+(,\d+)?$/.test(s);
  if (!numero && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const COLUNAS = [
  "Número", "Data", "Hora", "Situação", "Operador", "Frentista/vendedor", "Cliente", "Pagamento",
  "Subtotal", "Desconto", "Taxa de entrega", "Total", "Motivo do cancelamento",
];

/**
 * Uma linha por venda, separador ";" e vírgula decimal (abre direto no Excel
 * em português). Começa com BOM para os acentos saírem certos.
 */
export function planilhaCsv(vendas: LinhaPlanilha[]): string {
  const linhas = vendas.map((v) =>
    [
      v.numero,
      v.data,
      v.hora,
      v.status === "cancelada" ? "Cancelada" : "Concluída",
      v.operador,
      v.funcionario,
      v.cliente,
      v.pagamentos.map((p) => `${FORMA_NOME[p.forma]} ${decimalBR(p.valor)}`).join(" + "),
      decimalBR(v.subtotal),
      decimalBR(v.desconto),
      decimalBR(v.taxa_entrega),
      decimalBR(v.total),
      v.motivo_cancelamento,
    ]
      .map(campo)
      .join(";"),
  );
  return `﻿${[COLUNAS.join(";"), ...linhas].join("\r\n")}\r\n`;
}
