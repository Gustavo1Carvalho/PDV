import { formatBRL } from "@/lib/money";

type Row = { name?: string | number; value?: number | string; color?: string; dataKey?: string | number };

/** Tooltip padrão dos gráficos: texto sempre nas cores de texto do tema; a cor da série só no marcador. */
export function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
}: {
  active?: boolean;
  payload?: readonly Row[];
  label?: string | number;
  labelFormatter?: (label: string | number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs shadow-pop">
      <p className="mb-1.5 font-medium">{label !== undefined && labelFormatter ? labelFormatter(label) : label}</p>
      <ul className="flex flex-col gap-1">
        {payload.map((p) => (
          <li key={String(p.dataKey)} className="flex items-center gap-2">
            <span className="size-2 rounded-[3px]" style={{ background: p.color }} />
            <span className="text-muted-foreground">{p.name}</span>
            <span className="num ml-auto font-medium">{typeof p.value === "number" ? formatBRL(p.value) : p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
