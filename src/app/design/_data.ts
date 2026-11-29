/**
 * Dados de EXEMPLO para a página /design e as telas provisórias.
 * Determinísticos (sem Math.random) para que a página seja pré-renderizada.
 */
import type { ReceitaDia } from "@/components/charts/revenue-by-day";
import type { Acumulado } from "@/components/charts/month-comparison";

// Gerador pseudo-aleatório com semente fixa (mulberry32).
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Faturamento diário em centavos; sexta e sábado mais fortes, domingo fraco. */
function gerarMes(ano: number, mes: number, seed: number, dias: number): ReceitaDia[] {
  const r = rng(seed);
  return Array.from({ length: dias }, (_, i) => {
    const dow = new Date(Date.UTC(ano, mes - 1, i + 1)).getUTCDay();
    const peso = [0.7, 0.9, 0.95, 1, 1.05, 1.3, 1.4][dow];
    const base = 320000 * peso * (0.85 + r() * 0.3);
    return { dia: i + 1, faturamento: Math.round(base / 100) * 100 };
  });
}

// Novembro de 2026 até o dia 29 (hoje no exemplo), outubro completo.
export const NOVEMBRO = gerarMes(2026, 11, 11, 29);
export const OUTUBRO = gerarMes(2026, 10, 10, 31);

export const ACUMULADO: Acumulado[] = (() => {
  let a = 0;
  let b = 0;
  return Array.from({ length: 30 }, (_, i) => {
    b += OUTUBRO[i]?.faturamento ?? 0;
    const atual = NOVEMBRO[i];
    if (atual) a += atual.faturamento;
    return { dia: i + 1, atual: atual ? a : null, anterior: b };
  });
})();

const soma = (xs: ReceitaDia[]) => xs.reduce((s, d) => s + d.faturamento, 0);

export const RESUMO = {
  faturamento: soma(NOVEMBRO),
  faturamentoAnterior: soma(OUTUBRO.slice(0, 29)),
  vendas: 2144,
  vendasAnterior: 2061,
  lucro: Math.round(soma(NOVEMBRO) * 0.231),
  lucroAnterior: Math.round(soma(OUTUBRO.slice(0, 29)) * 0.238),
  projecao: Math.round((soma(NOVEMBRO) / 29) * 30),
};
