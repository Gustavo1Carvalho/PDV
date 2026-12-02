/**
 * Códigos de barras de produto.
 *
 * EAN-13, EAN-8 e UPC-A (12) têm dígito verificador: o último dígito confere
 * os outros (pesos 3 e 1 alternados a partir da direita). Se não bater, quase
 * sempre é código digitado errado. Códigos internos da loja (outros tamanhos
 * ou com letras) não têm essa conta e continuam aceitos.
 */

export const FORMATO_CODIGO = /^[0-9A-Za-z.-]{1,40}$/;

export const AVISO_CODIGO_ERRADO = "Esse código parece estar errado, confira.";

/** Dígito verificador GTIN dos dígitos sem o último (EAN-8, UPC-A, EAN-13). */
export function digitoVerificador(semDigito: string): number {
  let soma = 0;
  for (let i = 0; i < semDigito.length; i++) {
    const daDireita = semDigito.length - i; // 1 = mais à direita
    soma += Number(semDigito[i]) * (daDireita % 2 === 1 ? 3 : 1);
  }
  return (10 - (soma % 10)) % 10;
}

/** O código tem o tamanho de EAN-8, UPC-A ou EAN-13 (só números). */
export const temDigitoVerificador = (codigo: string) => /^(\d{8}|\d{12}|\d{13})$/.test(codigo);

/**
 * true quando o código é EAN-8/UPC-A/EAN-13 e o dígito verificador não bate.
 * Códigos internos de outros tamanhos nunca são suspeitos.
 */
export function codigoSuspeito(codigo: string): boolean {
  const c = codigo.trim();
  if (!temDigitoVerificador(c)) return false;
  return digitoVerificador(c.slice(0, -1)) !== Number(c.at(-1));
}
