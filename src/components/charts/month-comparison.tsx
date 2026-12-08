"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRL } from "@/lib/money";
import { ChartTooltip } from "./chart-tooltip";

export type Acumulado = { dia: number; atual: number | null; anterior: number | null };

const axisTick = { fill: "var(--muted-foreground)", fontSize: 11 };

/**
 * Faturamento acumulado: mês atual (marca) contra mês anterior (neutro).
 * Legenda sempre presente com 2 séries; identidade nunca só pela cor (linha cheia × tracejada).
 */
export function MonthComparison({
  data,
  labels,
}: {
  data: Acumulado[];
  labels: { atual: string; anterior: string };
}) {
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-4 rounded-full bg-chart-1" />
          {labels.atual}
        </li>
        <li className="flex items-center gap-2">
          <span className="h-0 w-4 border-t-2 border-dashed border-chart-2" />
          {labels.anterior}
        </li>
      </ul>
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="dia" tickLine={false} axisLine={false} tick={axisTick} interval="preserveStartEnd" minTickGap={12} />
            <YAxis
              width={64}
              tickLine={false}
              axisLine={false}
              tick={axisTick}
              tickFormatter={(v: number) => formatBRL(v, { compact: true })}
            />
            <Tooltip
              cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
              content={<ChartTooltip labelFormatter={(d) => `Até o dia ${d}`} />}
            />
            <Line
              dataKey="anterior"
              name={labels.anterior}
              stroke="var(--chart-2)"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
              activeDot={{ r: 4, fill: "var(--chart-2)", stroke: "var(--card)", strokeWidth: 2 }}
            />
            <Line
              dataKey="atual"
              name={labels.atual}
              stroke="var(--chart-1)"
              strokeWidth={2}
              dot={false}
              connectNulls={false}
              activeDot={{ r: 4, fill: "var(--chart-1)", stroke: "var(--card)", strokeWidth: 2 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
