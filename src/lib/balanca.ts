/**
 * Etiqueta de balança (EAN-13), igual à _ler_etiqueta() do banco:
 *   prefixo (1) + código do produto (4–6) + … + valor (5–6) + dígito verificador
 * O valor é o preço total em centavos ou o peso em gramas.
 * Padrão (Toledo, o mais comum): 2 · 4 dígitos de código · preço total.
 */
import { totalItem, type Centavos } from "./money";
import { MIL } from "./quantity";

export type ConfigBalanca = {
  prefixo: string;
  digitosCodigo: number;
  tipo: "preco" | "peso";
  digitosValor: number;
};

export const BALANCA_PADRAO: ConfigBalanca = { prefixo: "2", digitosCodigo: 4, tipo: "preco", digitosValor: 5 };

export function digitoEan13(doze: string): number {
  const soma = [...doze].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10;
}

export function ean13Valido(codigo: string): boolean {
  return /^\d{13}$/.test(codigo) && digitoEan13(codigo.slice(0, 12)) === Number(codigo[12]);
}

/** Lê a etiqueta. null se o código não tem o formato de etiqueta desta loja. */
export function lerEtiqueta(codigo: string, cfg: ConfigBalanca): { codigoProduto: string; valor: number } | null {
  if (!/^\d{13}$/.test(codigo) || codigo[0] !== cfg.prefixo || !ean13Valido(codigo)) return null;
  const codigoProduto = codigo.slice(1, 1 + cfg.digitosCodigo);
  const valor = Number(codigo.slice(12 - cfg.digitosValor, 12));
  return valor > 0 ? { codigoProduto, valor } : null;
}

/** Monta uma etiqueta (para o exemplo na configuração e para testes). */
export function montarEtiqueta(codigoProduto: string, valor: number, cfg: ConfigBalanca): string {
  const meio = 12 - 1 - cfg.digitosCodigo - cfg.digitosValor;
  const doze = cfg.prefixo + codigoProduto.padStart(cfg.digitosCodigo, "0") + "0".repeat(meio) + String(valor).padStart(cfg.digitosValor, "0");
  return doze + digitoEan13(doze);
}

/**
 * Quantidade (milésimos de kg) e total da etiqueta.
 * Preço: total = impresso; quantidade = preço ÷ preço do quilo (3 casas, meio para cima).
 * Peso: quantidade = gramas; total calculado.
 */
export function itemDaEtiqueta(valor: number, tipo: ConfigBalanca["tipo"], precoKg: Centavos): { quantidade: number; total: Centavos; totalFixo?: Centavos } {
  if (tipo === "peso") return { quantidade: valor, total: totalItem(precoKg, valor) };
  // round(valor × 1000 ÷ preço) em inteiros (sem erro de vírgula flutuante)
  const quantidade = Math.max(1, Math.floor((2 * valor * MIL + precoKg) / (2 * precoKg)));
  return { quantidade, total: valor, totalFixo: valor };
}
