"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";
import { formatBRL, type Centavos } from "@/lib/money";

/**
 * Campo de valor no estilo calculadora: cada dígito entra pela direita
 * (digitar 1 2 5 0 → R$ 12,50). É o padrão que operador de caixa já conhece.
 * O valor é sempre inteiro em centavos.
 *
 * Ao entrar no campo, o valor que já estava fica selecionado e o primeiro
 * dígito o SUBSTITUI (não soma por trás: digitar 10000 por cima de R$ 100,00
 * dá R$ 100,00, e não R$ 100.001,00). Depois do primeiro dígito, segue como
 * calculadora. No celular o teclado troca o texto selecionado do mesmo jeito.
 */
export function CurrencyInput({
  value,
  onChange,
  className,
  size = "default",
  max = 99_999_999,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange" | "size"> & {
  value: Centavos;
  onChange: (centavos: Centavos) => void;
  size?: "default" | "lg";
  max?: Centavos;
}) {
  // true logo depois de entrar no campo: o próximo dígito começa um valor novo.
  const substituir = useRef(false);

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      const base = substituir.current ? 0 : value;
      substituir.current = false;
      const next = base * 10 + Number(e.key);
      if (next <= max) onChange(next);
    } else if (e.key === "Backspace") {
      e.preventDefault();
      substituir.current = false;
      onChange(Math.floor(value / 10));
    } else if (e.key === "Delete") {
      e.preventDefault();
      substituir.current = false;
      onChange(0);
    }
    props.onKeyDown?.(e);
  }

  function handleFocus(e: React.FocusEvent<HTMLInputElement>) {
    substituir.current = true;
    const campo = e.currentTarget;
    // seleciona depois do clique (senão o clique tira a seleção)
    requestAnimationFrame(() => {
      if (document.activeElement === campo) campo.select();
    });
    props.onFocus?.(e);
  }

  // Fallback para teclados virtuais que não disparam keydown com a tecla real.
  function handleInput(e: React.FormEvent<HTMLInputElement>) {
    substituir.current = false;
    const digits = e.currentTarget.value.replace(/\D/g, "");
    const next = Number(digits || "0");
    if (next <= max) onChange(next);
  }

  return (
    <input
      {...props}
      inputMode="numeric"
      autoComplete="off"
      value={formatBRL(value)}
      onKeyDown={handleKeyDown}
      onChange={handleInput}
      onFocus={handleFocus}
      className={cn(
        "num w-full min-w-0 rounded-lg border border-input bg-card px-3 text-right font-medium transition-colors outline-none",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40",
        size === "lg" ? "h-14 text-2xl" : "h-9 text-sm pointer-coarse:h-11",
        className,
      )}
    />
  );
}
