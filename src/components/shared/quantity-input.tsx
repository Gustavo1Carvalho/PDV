"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { isFracionavel, parseQuantidade, type Unidade } from "@/lib/quantity";

const fmt3 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const fmt0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0, useGrouping: false });

function exibir(milesimos: number, unidade: Unidade) {
  return isFracionavel(unidade) ? fmt3.format(milesimos / 1000).replace(/\./g, "") : fmt0.format(milesimos / 1000);
}

/**
 * Quantidade com digitação NORMAL ("1,5" → 1,500 kg). Diferente do campo de
 * dinheiro, aqui não há preenchimento pela direita: o operador digita como lê
 * na balança ou na bomba. Aceita até 3 casas em KG/L e só inteiros em UN/CX.
 * O valor é sempre inteiro em milésimos.
 */
export function QuantityInput({
  value,
  onChange,
  unidade,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange"> & {
  value: number;
  onChange: (milesimos: number) => void;
  unidade: Unidade;
}) {
  const [texto, setTexto] = useState(() => exibir(value, unidade));
  const [editando, setEditando] = useState(false);
  const parsed = parseQuantidade(texto);
  const valido = parsed !== null && (isFracionavel(unidade) || parsed % 1000 === 0);

  return (
    <input
      {...props}
      inputMode={isFracionavel(unidade) ? "decimal" : "numeric"}
      autoComplete="off"
      aria-invalid={!valido || undefined}
      value={editando ? texto : exibir(value, unidade)}
      onFocus={(e) => {
        setEditando(true);
        setTexto(exibir(value, unidade));
        props.onFocus?.(e);
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,]/g, "");
        setTexto(t);
        const q = parseQuantidade(t);
        if (q !== null && (isFracionavel(unidade) || q % 1000 === 0)) onChange(q);
      }}
      onBlur={(e) => {
        setEditando(false);
        props.onBlur?.(e);
      }}
      className={cn(
        "num h-9 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-right font-medium transition-colors outline-none pointer-coarse:h-11",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20",
        className,
      )}
    />
  );
}
