import { cn } from "@/lib/utils";
import { formatBRL, type Centavos } from "@/lib/money";

/**
 * Total gigante da venda. A `key` muda a cada valor e reinicia a animação
 * "bump", um pulso curto que confirma a atualização sem distrair.
 */
export function BigTotal({
  value,
  label = "Total",
  detail,
  className,
}: {
  value: Centavos;
  label?: string;
  detail?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1", className)} aria-live="polite">
      <span className="flex items-center justify-between gap-2 text-xs font-medium tracking-wider text-muted-foreground uppercase">
        {label}
        {detail && <span className="num tracking-normal normal-case">{detail}</span>}
      </span>
      <span
        key={value}
        className="num block origin-left animate-bump text-5xl leading-none font-semibold tracking-tighter sm:text-6xl"
      >
        {formatBRL(value)}
      </span>
    </div>
  );
}
