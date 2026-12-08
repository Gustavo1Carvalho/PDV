/**
 * Gera um UUID v4 em qualquer contexto.
 *
 * `crypto.randomUUID()` só existe em contexto seguro (https ou localhost):
 * num celular abrindo http://192.168.x.x ele é `undefined` e a chamada quebra.
 * `crypto.getRandomValues()` funciona fora do https, então é o caminho
 * alternativo; `Math.random()` fica só como última saída (navegador muito antigo).
 */
export function novoUuid(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (typeof c?.randomUUID === "function") return c.randomUUID();

  const b = new Uint8Array(16);
  if (typeof c?.getRandomValues === "function") c.getRandomValues(b);
  else for (let i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256);

  b[6] = (b[6] & 0x0f) | 0x40; // versão 4
  b[8] = (b[8] & 0x3f) | 0x80; // variante RFC 4122
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
