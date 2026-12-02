/** Formatação de datas e percentuais — sempre pt-BR e fuso America/Sao_Paulo. */

import { MINUS } from "./money";

export const TIMEZONE = "America/Sao_Paulo";
export const LOCALE = "pt-BR";

const dataFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric" });
const dataHoraFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const horaFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" });
const diaMesFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TIMEZONE, day: "2-digit", month: "2-digit" });
const mesFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", month: "long", year: "numeric" });
const mesCurtoFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", month: "long" });

type DateInput = Date | string | number;
const toDate = (d: DateInput) => (d instanceof Date ? d : new Date(d));

export const formatData = (d: DateInput) => dataFmt.format(toDate(d));
export const formatDataHora = (d: DateInput) => dataHoraFmt.format(toDate(d));
export const formatHora = (d: DateInput) => horaFmt.format(toDate(d));
/** "30/11 às 14:51" */
export const formatDiaHora = (d: DateInput) => `${diaMesFmt.format(toDate(d))} às ${horaFmt.format(toDate(d))}`;

/** true se a data é de um dia anterior a hoje (no fuso de São Paulo). */
export function deDiaAnterior(d: DateInput, agora: DateInput = Date.now()): boolean {
  const iso = (x: DateInput) => new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(toDate(x));
  return iso(d) < iso(agora);
}

/** Dia (AAAA-MM-DD) no fuso de São Paulo. */
export const diaSP = (d: DateInput = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(toDate(d));

/** "2026-12-02" + n dias (conta no calendário, sem fuso). */
export function somarDias(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** "2026-12-02" → "02/12/2026" */
export const formatDia = (dia: string) => dia.split("-").reverse().join("/");

/** "2026-11" → "novembro de 2026" */
export function formatMes(anoMes: string, { comAno = true } = {}): string {
  const [ano, mes] = anoMes.split("-").map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, 1));
  return (comAno ? mesFmt : mesCurtoFmt).format(d);
}

export const capitalizar = (s: string) => s.charAt(0).toLocaleUpperCase(LOCALE) + s.slice(1);

const PARTICULAS = new Set(["da", "das", "de", "do", "dos", "e"]);

/**
 * Nome de pessoa para exibição: "GUSTAVO CARVALHO" → "Gustavo Carvalho",
 * "maria da silva" → "Maria da Silva". Se a pessoa já escreveu com maiúsculas
 * e minúsculas misturadas, respeita como está (ex.: "McDonald").
 */
export function nomeProprio(nome: string): string {
  const limpo = nome.trim().replace(/\s+/g, " ");
  const temMaiuscula = limpo !== limpo.toLocaleLowerCase(LOCALE);
  const temMinuscula = limpo !== limpo.toLocaleUpperCase(LOCALE);
  if (temMaiuscula && temMinuscula) return limpo;
  return limpo
    .toLocaleLowerCase(LOCALE)
    .split(" ")
    .map((p, i) => (i > 0 && PARTICULAS.has(p) ? p : p.replace(/(^|[-'’])(\p{L})/gu, (_, sep, l) => sep + l.toLocaleUpperCase(LOCALE))))
    .join(" ");
}

const pctFmt = new Intl.NumberFormat(LOCALE, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const intFmt = new Intl.NumberFormat(LOCALE);

/** 0.123 → "12,3%"; negativos com "−". */
export function formatPercent(fracao: number): string {
  const body = pctFmt.format(Math.abs(fracao));
  return fracao < 0 ? `${MINUS}${body}` : body;
}

export const formatInteiro = (n: number) => intFmt.format(n);

/** Dias inteiros que faltam até `fim` (arredonda para cima; nunca negativo). */
export function diasRestantes(fim: DateInput, agora: number = Date.now()): number {
  return Math.max(0, Math.ceil((toDate(fim).getTime() - agora) / 86_400_000));
}

export type Direcao = "up" | "down" | "flat";

/** Variação relativa entre períodos. pct null quando não há base de comparação. */
export function variacao(atual: number, anterior: number): { pct: number | null; direcao: Direcao } {
  if (anterior === 0) return { pct: null, direcao: atual > 0 ? "up" : atual < 0 ? "down" : "flat" };
  const pct = (atual - anterior) / Math.abs(anterior);
  const direcao: Direcao = Math.abs(pct) < 0.0005 ? "flat" : pct > 0 ? "up" : "down";
  return { pct, direcao };
}
