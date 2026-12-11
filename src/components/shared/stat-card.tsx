import { cn } from "@/lib/utils";
import { ValorAjustavel } from "./valor-ajustavel";

/** Cartão de indicador: rótulo, número grande, comparação e nota. */
export function StatCard({
  label,
  value,
  delta,
  hint,
  extra,
  className,
}: {
  label: string;
  value: React.ReactNode;
  delta?: React.ReactNode;
  hint?: React.ReactNode;
  /** linha(s) a mais embaixo, para uma explicação curta */
  extra?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("@container flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-4 shadow-card", className)}>
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <ValorAjustavel max="1.75rem">{value}</ValorAjustavel>
      {(delta || hint) && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {delta}
          {hint}
        </span>
      )}
      {extra && <span className="flex flex-col gap-1 text-xs text-muted-foreground">{extra}</span>}
    </div>
  );
}
