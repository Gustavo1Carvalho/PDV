/** Documentos e telefones brasileiros. */

/** Remove pontuação; mantém letras (CNPJ alfanumérico) em maiúsculas. */
export const normalizarCNPJ = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, "");
export const somenteDigitos = (s: string) => s.replace(/\D/g, "");

/**
 * Dígito verificador módulo 11 (pesos 2..9 da direita para a esquerda).
 * Para o CNPJ alfanumérico, cada caractere vale (código ASCII − 48):
 * dígitos mantêm o valor e "A" vale 17, "B" 18 etc.
 */
function dvMod11(base: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = base.length - 1; i >= 0; i--) {
    soma += (base.charCodeAt(i) - 48) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Valida CNPJ numérico e alfanumérico (Receita Federal, a partir de julho/2026). */
export function validarCNPJ(valor: string): boolean {
  const c = normalizarCNPJ(valor);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c)) return false;
  if (/^(\d)\1{13}$/.test(c)) return false;
  const d1 = dvMod11(c.slice(0, 12));
  const d2 = dvMod11(c.slice(0, 12) + d1);
  return c.endsWith(`${d1}${d2}`);
}

export function formatarCNPJ(valor: string): string {
  const c = normalizarCNPJ(valor).slice(0, 14);
  // Máscara XX.XXX.XXX/XXXX-XX aplicada progressivamente (serve enquanto digita).
  const partes: [string, number, number][] = [["", 0, 2], [".", 2, 5], [".", 5, 8], ["/", 8, 12], ["-", 12, 14]];
  return partes
    .filter(([, ini]) => c.length > ini)
    .map(([sep, ini, fim]) => sep + c.slice(ini, fim))
    .join("");
}

export function validarCPF(valor: string): boolean {
  const c = somenteDigitos(valor);
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (base: string, pesoInicial: number) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoInicial - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(c.slice(0, 9), 10) === Number(c[9]) && dv(c.slice(0, 10), 11) === Number(c[10]);
}

/** Telefone com DDD: 10 (fixo) ou 11 dígitos (celular começando com 9). */
export function validarTelefone(valor: string): boolean {
  const t = somenteDigitos(valor);
  if (!/^[1-9][1-9]\d{8,9}$/.test(t)) return false;
  return t.length === 10 || t[2] === "9";
}

export function formatarTelefone(valor: string): string {
  const t = somenteDigitos(valor).slice(0, 11);
  if (t.length <= 2) return t.length ? `(${t}` : "";
  if (t.length <= 6) return `(${t.slice(0, 2)}) ${t.slice(2)}`;
  if (t.length <= 10) return `(${t.slice(0, 2)}) ${t.slice(2, 6)}-${t.slice(6)}`;
  return `(${t.slice(0, 2)}) ${t.slice(2, 7)}-${t.slice(7)}`;
}

export function formatarCPF(valor: string): string {
  const c = somenteDigitos(valor).slice(0, 11);
  const partes: [string, number, number][] = [["", 0, 3], [".", 3, 6], [".", 6, 9], ["-", 9, 11]];
  return partes
    .filter(([, ini]) => c.length > ini)
    .map(([sep, ini, fim]) => sep + c.slice(ini, fim))
    .join("");
}

/** CPF ou CNPJ (numérico ou alfanumérico), conforme o tamanho. */
export function validarDocumento(valor: string): boolean {
  const c = normalizarCNPJ(valor);
  return c.length === 11 ? validarCPF(c) : validarCNPJ(c);
}

/** Máscara de CPF até 11 dígitos; com letra ou mais caracteres, de CNPJ. */
export function formatarDocumento(valor: string): string {
  const c = normalizarCNPJ(valor);
  return c.length <= 11 && /^\d*$/.test(c) ? formatarCPF(c) : formatarCNPJ(c);
}
