"use client";

/**
 * Configuração da impressora DESTE computador (cada caixa pode ter a sua):
 * largura da bobina (58 ou 80 mm) e impressão automática ao finalizar.
 * Fica no navegador; não vai para o banco.
 */
import { useSyncExternalStore } from "react";

export type Largura = 58 | 80;
export type ConfigImpressora = { largura: Largura; automatica: boolean };

export const COLUNAS: Record<Largura, number> = { 58: 32, 80: 42 };
const PADRAO: ConfigImpressora = { largura: 80, automatica: false };
const CHAVE = "balcao:impressora";

let cache: { raw: string | null; valor: ConfigImpressora } | null = null;
const ouvintes = new Set<() => void>();

function ler(): ConfigImpressora {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CHAVE);
  } catch {}
  if (cache && cache.raw === raw) return cache.valor;
  let valor = PADRAO;
  try {
    const o = raw ? JSON.parse(raw) : null;
    if (o && (o.largura === 58 || o.largura === 80) && typeof o.automatica === "boolean") valor = o;
  } catch {}
  cache = { raw, valor };
  return valor;
}

export function salvarConfigImpressora(c: ConfigImpressora) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(c));
  } catch {}
  cache = null;
  ouvintes.forEach((o) => o());
}

export function useConfigImpressora() {
  return useSyncExternalStore(
    (cb) => {
      ouvintes.add(cb);
      return () => ouvintes.delete(cb);
    },
    ler,
    () => PADRAO,
  );
}

/**
 * Imprime o elemento .cupom-papel da tela. Com o Chrome aberto pelo atalho com
 * --kiosk-printing, vai direto para a impressora padrão, sem janela.
 */
export function imprimirCupom(largura: Largura) {
  const html = document.documentElement;
  const classes = ["imprimindo-cupom", `cupom-${largura}`];
  html.classList.add(...classes);
  const limpar = () => {
    html.classList.remove(...classes);
    window.removeEventListener("afterprint", limpar);
  };
  window.addEventListener("afterprint", limpar);
  // Dá um quadro para o navegador aplicar o estilo de impressão.
  requestAnimationFrame(() => window.print());
}
