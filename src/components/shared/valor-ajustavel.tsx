import { cn } from "@/lib/utils";

/**
 * Número grande que diminui sozinho quando não cabe no cartão
 * ("R$ 100.085,00" num cartão estreito do tablet não corta mais).
 * O cartão em volta precisa ter a classe "@container".
 * Conta as letras do valor e limita a fonte a ~100% da largura do cartão.
 */
export function ValorAjustavel({ children, max, className }: { children: React.ReactNode; max: string; className?: string }) {
  const letras = typeof children === "string" || typeof children === "number" ? String(children).length : 8;
  return (
    <span
      className={cn("num block leading-none font-semibold tracking-tight whitespace-nowrap", className)}
      style={{ fontSize: `min(${max}, calc(100cqi / ${Math.max(letras, 4) * 0.6}))` }}
    >
      {children}
    </span>
  );
}
