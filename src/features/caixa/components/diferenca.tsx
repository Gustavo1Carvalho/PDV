import { CheckIcon } from "lucide-react";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";

/**
 * Diferença do fechamento (contado − esperado).
 * Falta: carmim com "−". Sobra: "+" em cor neutra (não é dinheiro entrando).
 * O sinal e a palavra sempre acompanham a cor.
 */
export function Diferenca({ valor, className }: { valor: number; className?: string }) {
  if (valor === 0) {
    return (
      <span className={cn("num inline-flex items-center gap-1 font-medium", className)}>
        <CheckIcon className="size-4 text-positive" /> {formatBRL(0)} · confere
      </span>
    );
  }
  return (
    <span className={cn("num font-medium", valor < 0 && "text-negative", className)}>
      {formatBRL(valor, { sign: "always" })} · {valor < 0 ? "falta" : "sobra"}
    </span>
  );
}
