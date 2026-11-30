/**
 * Venda em andamento guardada no navegador (localStorage), por loja.
 * Se a internet cair ou a página recarregar, o carrinho e a chave da venda
 * continuam aqui; tentar de novo usa a MESMA chave e o banco não duplica.
 */
import { useCallback, useSyncExternalStore } from "react";
import { VENDA_VAZIA, type EstadoVenda } from "./carrinho";

const VERSAO = 1;
const chaveStorage = (loja: string) => `balcao:venda:${loja}`;

const memoria = new Map<string, string>(); // fallback se o localStorage estiver bloqueado
const cache = new Map<string, { raw: string | null; valor: EstadoVenda }>();
const ouvintes = new Set<() => void>();

function lerRaw(loja: string): string | null {
  try {
    return localStorage.getItem(chaveStorage(loja));
  } catch {
    return memoria.get(loja) ?? null;
  }
}

function valido(v: unknown): v is EstadoVenda {
  const e = v as EstadoVenda;
  return Boolean(e) && Array.isArray(e.linhas) && typeof e.desconto === "number" && typeof e.entrega === "object";
}

export function lerVenda(loja: string): EstadoVenda {
  const raw = lerRaw(loja);
  const c = cache.get(loja);
  if (c && c.raw === raw) return c.valor; // mesma referência enquanto nada mudar
  let valor = VENDA_VAZIA;
  if (raw) {
    try {
      const obj = JSON.parse(raw);
      if (obj?.v === VERSAO && valido(obj.venda)) valor = obj.venda;
    } catch {}
  }
  cache.set(loja, { raw, valor });
  return valor;
}

export function gravarVenda(loja: string, venda: EstadoVenda) {
  const raw = venda.linhas.length || venda.cliente ? JSON.stringify({ v: VERSAO, venda }) : null;
  try {
    if (raw) localStorage.setItem(chaveStorage(loja), raw);
    else localStorage.removeItem(chaveStorage(loja));
  } catch {
    if (raw) memoria.set(loja, raw);
    else memoria.delete(loja);
  }
  ouvintes.forEach((o) => o());
}

function inscrever(cb: () => void) {
  ouvintes.add(cb);
  // Outra aba do mesmo navegador mexeu no carrinho: mantém as duas iguais.
  const aoMudarStorage = (e: StorageEvent) => e.key?.startsWith("balcao:venda:") && cb();
  window.addEventListener("storage", aoMudarStorage);
  return () => {
    ouvintes.delete(cb);
    window.removeEventListener("storage", aoMudarStorage);
  };
}

/** Estado da venda + função para atualizar (persistindo a cada mudança). */
export function useVenda(loja: string) {
  const venda = useSyncExternalStore(inscrever, () => lerVenda(loja), () => VENDA_VAZIA);
  const atualizar = useCallback((f: (v: EstadoVenda) => EstadoVenda) => gravarVenda(loja, f(lerVenda(loja))), [loja]);
  return [venda, atualizar] as const;
}
