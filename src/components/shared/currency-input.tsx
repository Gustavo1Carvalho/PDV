"use client";

import { cn } from "@/lib/utils";
import { formatBRL, type Centavos } from "@/lib/money";

/**
 * Campo de valor no estilo calculadora: cada dígito entra pela direita
 * (digitar 1 2 5 0 → R$ 12,50). É o padrão que operador de caixa já conhece.
 * O valor é sempre inteiro em centavos.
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
  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      const next = value * 10 + Number(e.key);
      if (next <= max) onChange(next);
    } else if (e.key === "Backspace") {
      e.preventDefault();
      onChange(Math.floor(value / 10));
    } else if (e.key === "Delete") {
      e.preventDefault();
      onChange(0);
    }
    props.onKeyDown?.(e);
  }

  // Fallback para teclados virtuais que não disparam keydown com a tecla real.
  function handleInput(e: React.FormEvent<HTMLInputElement>) {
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
      className={cn(
        "num w-full min-w-0 rounded-lg border border-input bg-card px-3 text-right font-medium transition-colors outline-none",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40",
        size === "lg" ? "h-14 text-2xl" : "h-9 text-sm pointer-coarse:h-11",
        className,
      )}
    />
  );
}
