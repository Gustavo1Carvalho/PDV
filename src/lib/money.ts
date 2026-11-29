/**
 * Dinheiro no Balcão PDV é SEMPRE um inteiro em centavos.
 * Nunca use float para valores monetários; converta na borda (input/exibição).
 */

export type Centavos = number;

/** Sinal de menos tipográfico (U+2212). Usado em todo valor negativo exibido. */
export const MINUS = "−";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const brlInteiro = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});

const brlCompact = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

export function assertCentavos(value: number): asserts value is Centavos {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`Valor monetário inválido (esperado inteiro em centavos): ${value}`);
  }
}

export type SignMode = "auto" | "always" | "never";

/**
 * Formata centavos em reais (pt-BR).
 * - "auto": negativos com "−", positivos sem sinal.
 * - "always": "+" ou "−" sempre (movimentações de caixa).
 * - "never": valor absoluto.
 */
export function formatBRL(
  centavos: Centavos,
  {
    sign = "auto",
    compact = false,
    semCentavos = false,
  }: { sign?: SignMode; compact?: boolean; /** para títulos: "R$ 99.367" */ semCentavos?: boolean } = {},
): string {
  assertCentavos(centavos);
  const abs = Math.abs(centavos);
  const fmt = compact ? brlCompact : semCentavos ? brlInteiro : brl;
  const body = fmt.format(abs / 100);
  if (sign === "never" || centavos === 0) return body;
  if (centavos < 0) return `${MINUS}${body}`;
  return sign === "always" ? `+${body}` : body;
}

/**
 * Converte texto digitado em centavos. Aceita "1.234,56", "R$ 12,5", "12", "-3,10", "0,99".
 * Também tolera ponto como decimal quando não há vírgula e há no máximo 2 casas ("12.50").
 * Retorna null se o texto não for um valor válido.
 */
export function parseBRL(input: string): Centavos | null {
  let s = input.trim().replace(/R\$/gi, "").replace(/\s| /g, "");
  if (!s) return null;

  let negative = false;
  if (/^[-−]/.test(s)) {
    negative = true;
    s = s.slice(1);
  }

  // Parte inteira: só dígitos, ou dígitos com separador de milhar em grupos de 3 ("1.234.567").
  const inteiroValido = (i: string) => /^\d*$/.test(i) || /^\d{1,3}(\.\d{3})+$/.test(i);

  let intPart: string;
  let fracPart = "";
  if (s.includes(",")) {
    const [i, f, ...rest] = s.split(",");
    if (rest.length || !inteiroValido(i)) return null;
    intPart = i.replace(/\./g, "");
    fracPart = f;
  } else if (/^\d+\.\d{1,2}$/.test(s)) {
    [intPart, fracPart] = s.split(".");
  } else {
    if (!inteiroValido(s)) return null;
    intPart = s.replace(/\./g, "");
  }

  if (intPart === "") intPart = "0";
  if (!/^\d+$/.test(intPart) || !/^\d{0,2}$/.test(fracPart)) return null;

  const cents = Number(intPart) * 100 + Number(fracPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

/**
 * Total de um item: preço unitário (centavos) × quantidade (milésimos).
 * Arredondamento comercial (meio para cima) no centavo.
 */
export function totalItem(precoCentavos: Centavos, quantidadeMilesimos: number): Centavos {
  assertCentavos(precoCentavos);
  if (!Number.isSafeInteger(quantidadeMilesimos)) {
    throw new TypeError(`Quantidade inválida (esperado inteiro em milésimos): ${quantidadeMilesimos}`);
  }
  const sign = Math.sign(precoCentavos) * Math.sign(quantidadeMilesimos);
  const abs = Math.abs(precoCentavos) * Math.abs(quantidadeMilesimos);
  // abs / 1000 com arredondamento meio-para-cima, em aritmética inteira.
  const rounded = Math.floor((abs + 500) / 1000);
  return sign < 0 ? -rounded : rounded;
}

/** Soma segura de centavos. */
export function somar(valores: readonly Centavos[]): Centavos {
  let total = 0;
  for (const v of valores) {
    assertCentavos(v);
    total += v;
  }
  assertCentavos(total);
  return total;
}

/**
 * Margem sobre o preço de venda, em fração (0.3 = 30%).
 * null quando o preço é zero (margem indefinida).
 */
export function margem(precoCentavos: Centavos, custoCentavos: Centavos): number | null {
  if (precoCentavos === 0) return null;
  return (precoCentavos - custoCentavos) / precoCentavos;
}

/** Troco do pagamento em dinheiro. Negativo = falta dinheiro. */
export function troco(totalCentavos: Centavos, recebidoCentavos: Centavos): Centavos {
  assertCentavos(totalCentavos);
  assertCentavos(recebidoCentavos);
  return recebidoCentavos - totalCentavos;
}
