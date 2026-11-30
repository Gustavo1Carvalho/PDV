"use client";

import { useEffect, useRef, type RefObject } from "react";
import { criarDetector, type Foco } from "./leitor";

/** Devolve um valor a um campo controlado pelo React (dispara o onChange). */
function restaurarValor(el: HTMLInputElement | HTMLTextAreaElement, valor: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, valor);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Escuta o leitor de código de barras na janela inteira. Funciona com o foco
 * em qualquer lugar: na busca, o próprio campo trata o Enter; fora dela, a
 * rajada é interceptada antes de chegar ao campo em foco.
 */
export function useLeitorCodigoBarras(busca: RefObject<HTMLInputElement | null>, onCodigo: (codigo: string) => void) {
  const cb = useRef(onCodigo);
  useEffect(() => {
    cb.current = onCodigo;
  });

  useEffect(() => {
    const detector = criarDetector();
    let anterior: { el: HTMLInputElement | HTMLTextAreaElement; valor: string } | null = null;

    function aoTeclar(e: KeyboardEvent) {
      if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
      const alvo = e.target;
      const campo = alvo instanceof HTMLInputElement || alvo instanceof HTMLTextAreaElement ? alvo : null;
      const foco: Foco = alvo === busca.current ? "busca" : campo ? "campo" : "outro";

      const acao = detector.tecla(e.key, e.timeStamp, foco);
      if (acao.tipo === "passar" && acao.inicio) {
        // Início de uma sequência: guarda o valor do campo antes do 1º caractere.
        anterior = foco === "campo" && campo ? { el: campo, valor: campo.value } : null;
      } else if (acao.tipo === "engolir") {
        e.preventDefault();
        e.stopPropagation();
      } else if (acao.tipo === "codigo") {
        e.preventDefault();
        e.stopPropagation();
        if (acao.restaurar && anterior) restaurarValor(anterior.el, anterior.valor);
        anterior = null;
        cb.current(acao.codigo);
      }
    }

    window.addEventListener("keydown", aoTeclar, { capture: true });
    return () => window.removeEventListener("keydown", aoTeclar, { capture: true });
  }, [busca]);
}

/** Bipe curto (Web Audio) para o operador perceber sem olhar a tela. */
export function bipe(tipo: "ok" | "erro") {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = tipo === "ok" ? 1200 : 220;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (tipo === "ok" ? 0.06 : 0.25));
    osc.onended = () => ctx.close();
  } catch {}
}
