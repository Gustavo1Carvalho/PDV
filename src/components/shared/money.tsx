import { cn } from "@/lib/utils";
import { formatBRL, type Centavos, type SignMode } from "@/lib/money";

/**
 * Valor monetário. Com `flow`, o valor representa dinheiro entrando (+, verde)
 * ou saindo (−, carmim). O sinal sempre aparece: a cor nunca é a única pista.
 */
export function Money({
  value,
  flow = false,
  sign,
  compact,
  className,
}: {
  value: Centavos;
  flow?: boolean;
  sign?: SignMode;
  compact?: boolean;
  className?: string;
}) {
  const signMode: SignMode = sign ?? (flow ? "always" : "auto");
  return (
    <span
      className={cn(
        "num whitespace-nowrap",
        flow && value > 0 && "text-positive",
        value < 0 && "text-negative",
        className,
      )}
    >
      {formatBRL(value, { sign: signMode, compact })}
    </span>
  );
}
