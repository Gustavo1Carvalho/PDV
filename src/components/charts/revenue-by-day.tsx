"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRL } from "@/lib/money";
import { ChartTooltip } from "./chart-tooltip";

export type ReceitaDia = { dia: number; faturamento: number };

const axisTick = { fill: "var(--muted-foreground)", fontSize: 11 };

/** Faturamento por dia (série principal, cor da marca) com linha de média neutra. */
export function RevenueByDay({ data, mes }: { data: ReceitaDia[]; mes: string }) {
  const media = data.length ? Math.round(data.reduce((s, d) => s + d.faturamento, 0) / data.length) : 0;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-[3px] bg-chart-1" />
          Faturamento do dia
        </li>
        <li className="flex items-center gap-2">
          <span className="w-4 border-t-[1.5px] border-dashed border-chart-5" />
          Média diária <span className="num font-medium text-foreground">{formatBRL(media)}</span>
        </li>
      </ul>
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 16, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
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
            cursor={{ fill: "var(--muted)", radius: 4 }}
            content={<ChartTooltip labelFormatter={(d) => `${d} de ${mes}`} />}
          />
          <Bar dataKey="faturamento" name="Faturamento" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={22} />
          <ReferenceLine
            y={media}
            stroke="var(--chart-5)"
            strokeDasharray="4 4"
            strokeWidth={1.5}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
    </div>
  );
}
