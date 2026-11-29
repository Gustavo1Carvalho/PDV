"use client";

import { useEffect, useRef } from "react";

/**
 * Atalho de teclado global (F2, F4, Escape…).
 * Teclas de função funcionam mesmo com foco em um campo; letras e números não,
 * para não roubar a digitação do operador.
 */
export function useHotkey(key: string, handler: (e: KeyboardEvent) => void, { enabled = true } = {}) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });

  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== key || e.repeat) return;
      const isFn = /^F\d{1,2}$/.test(key) || key === "Escape";
      const target = e.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable=true]");
      if (typing && !isFn) return;
      e.preventDefault();
      ref.current(e);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [key, enabled]);
}
