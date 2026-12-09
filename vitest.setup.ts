/**
 * Trava dos testes automáticos (Vitest): eles rodam só no banco local (PGlite)
 * e com respostas simuladas. Qualquer tentativa de falar com o Supabase ou com
 * o Asaas pela internet falha na hora, antes de sair do computador.
 */
import { exigirBancoDeTeste } from "./src/lib/banco-protegido.mjs";

const PROIBIDOS = /(^|\.)(supabase\.co|supabase\.com|supabase\.in|asaas\.com)$/i;

exigirBancoDeTeste(process.env.NEXT_PUBLIC_SUPABASE_URL, "Os testes automáticos (Vitest)");

const fetchOriginal = globalThis.fetch;
globalThis.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {}
  if (PROIBIDOS.test(host)) {
    throw new Error(`Teste tentou acessar ${host} pela internet. Os testes automáticos só usam o banco local (PGlite) e respostas simuladas.`);
  }
  return fetchOriginal(entrada, init);
}) as typeof fetch;
