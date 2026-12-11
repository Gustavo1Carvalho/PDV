import type { Centavos } from "@/lib/money";

/** Acima disso o fundo de troco pede confirmação (se também fugir do sugerido). */
export const FUNDO_ALTO: Centavos = 200_000; // R$ 2.000,00

/**
 * Fundo de troco fora do normal? Pega erro de digitação como "R$ 100.001,00"
 * (alguém digitou por cima do sugerido) antes de abrir o caixa errado.
 */
export function fundoForaDoNormal(fundo: Centavos, sugestao: Centavos | null): boolean {
  if (fundo <= FUNDO_ALTO) return false;
  return fundo > Math.max(sugestao ?? 0, 0) * 3;
}
