/**
 * Quantidades são inteiros em MILÉSIMOS (3 casas decimais), espelhando
 * numeric(12,3) no banco. 1 unidade = 1000; 1,250 kg = 1250.
 */

import { MINUS, type Centavos } from "./money";

export type Unidade = "UN" | "KG" | "L" | "CX";

export const MIL = 1000;

const fmt3 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const fmt0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Unidades fracionáveis aceitam 3 casas; UN e CX só inteiros. */
export function isFracionavel(unidade: Unidade): boolean {
  return unidade === "KG" || unidade === "L";
}

const SUFIXO: Record<Unidade, string> = { UN: "un", CX: "cx", KG: "kg", L: "L" };

export function formatQuantidade(milesimos: number, unidade: Unidade, { sufixo = true } = {}): string {
  const valor = milesimos / MIL;
  // Negativo com o sinal de menos tipográfico (regra do design: nunca só pela cor).
  const corpo = (isFracionavel(unidade) ? fmt3.format(valor) : fmt0.format(valor)).replace("-", MINUS);
  return sufixo ? `${corpo} ${SUFIXO[unidade]}` : corpo;
}

/** "1,250" → 1250; "3" → 3000; "0,5" → 500. Retorna null se inválido ou com mais de 3 casas. */
export function parseQuantidade(input: string): number | null {
  const s = input.trim().replace(/\s/g, "");
  const m = /^(\d+)(?:[.,](\d{1,3}))?$/.exec(s);
  if (!m) return null;
  const milesimos = Number(m[1]) * MIL + Number((m[2] ?? "").padEnd(3, "0"));
  return Number.isSafeInteger(milesimos) ? milesimos : null;
}

/**
 * Posto: litros (milésimos) para um valor em reais.
 * Trunca no mililitro para nunca cobrar mais do que o cliente pediu.
 */
export function litrosPorValor(valorCentavos: Centavos, precoPorLitroCentavos: Centavos): number {
  if (precoPorLitroCentavos <= 0) throw new RangeError("Preço por litro deve ser positivo");
  return Math.floor((valorCentavos * MIL) / precoPorLitroCentavos);
}

/** Distribuidora: converte caixas em unidades (milésimos). */
export function caixasParaUnidades(caixasMilesimos: number, unidadesPorCaixa: number): number {
  if (!Number.isInteger(unidadesPorCaixa) || unidadesPorCaixa <= 0) {
    throw new RangeError("Unidades por caixa deve ser um inteiro positivo");
  }
  return caixasMilesimos * unidadesPorCaixa;
}
