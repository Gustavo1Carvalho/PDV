import { cn } from "@/lib/utils";
import { formatPercent, variacao } from "@/lib/format";

/**
 * Comparação com o período anterior: ▲ 12,3% / ▼ 4,5% / = 0,0%.
 * `invertido` para métricas em que subir é ruim (ex.: cancelamentos).
 * A seta sempre acompanha a cor.
 */
export function Delta({
  atual,
  anterior,
  invertido = false,
  className,
}: {
  atual: number;
  anterior: number;
  invertido?: boolean;
  className?: string;
}) {
  const { pct, direcao } = variacao(atual, anterior);
  if (pct === null) {
    return <span className={cn("text-xs text-muted-foreground", className)}>sem base de comparação</span>;
  }
  const bom = direcao === "flat" ? null : (direcao === "up") !== invertido;
  const seta = direcao === "up" ? "▲" : direcao === "down" ? "▼" : "=";
  const rotulo = direcao === "up" ? "aumento de" : direcao === "down" ? "queda de" : "estável,";
  return (
    <span
      className={cn(
        "num inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
        bom === true && "bg-positive-soft text-positive",
        bom === false && "bg-negative-soft text-negative",
        bom === null && "bg-muted text-muted-foreground",
        className,
      )}
    >
      <span aria-hidden className="text-[0.65em]">{seta}</span>
      <span className="sr-only">{rotulo}</span>
      {formatPercent(Math.abs(pct))}
    </span>
  );
}
