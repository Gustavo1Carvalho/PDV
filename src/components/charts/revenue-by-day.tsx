"use client";

import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRL } from "@/lib/money";
import { ChartTooltip } from "./chart-tooltip";

export type ReceitaDia = { dia: number; faturamento: number };

const axisTick = { fill: "var(--muted-foreground)", fontSize: 11 };

/**
 * Faturamento por dia do mês, com a média diária tracejada.
 * `parcial`: dia de hoje num mês em andamento. A barra fica mais clara, com "hoje"
 * em cima, e a média conta só os dias completos (o dia pela metade puxaria para baixo).
 */
export function RevenueByDay({ data, mes, parcial }: { data: ReceitaDia[]; mes: string; parcial?: number }) {
  const completos = parcial ? data.filter((d) => d.dia !== parcial) : data;
  const media = completos.length ? Math.round(completos.reduce((s, d) => s + d.faturamento, 0) / completos.length) : null;
  const temParcial = parcial !== undefined && data.some((d) => d.dia === parcial);

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-[3px] bg-chart-1" />
          Faturamento do dia
        </li>
        {temParcial && (
          <li className="flex items-center gap-2">
            <span className="size-2.5 rounded-[3px] bg-chart-1 opacity-35" />
            Hoje (parcial)
          </li>
        )}
        {media !== null && (
          <li className="flex items-center gap-2">
            <span className="w-4 border-t-[1.5px] border-dashed border-chart-5" />
            {temParcial ? "Média dos dias completos" : "Média diária"}
            <span className="num font-medium text-foreground">{formatBRL(media)}</span>
          </li>
        )}
      </ul>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 16, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="dia" tickLine={false} axisLine={false} tick={axisTick} interval="preserveStartEnd" minTickGap={12} />
            <YAxis width={64} tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(v: number) => formatBRL(v, { compact: true })} />
            <Tooltip
              cursor={{ fill: "var(--muted)", radius: 4 }}
              content={<ChartTooltip labelFormatter={(d) => (Number(d) === parcial ? `${d} de ${mes} (hoje, parcial)` : `${d} de ${mes}`)} />}
            />
            <Bar dataKey="faturamento" name="Faturamento" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={22}>
              {data.map((d) => (
                <Cell key={d.dia} fillOpacity={d.dia === parcial ? 0.35 : 1} />
              ))}
              {temParcial && (
                <LabelList
                  dataKey="dia"
                  content={(p) => {
                    if (Number(p.value) !== parcial) return null;
                    const x = Number(p.x) + Number(p.width) / 2;
                    return (
                      <text x={x} y={Number(p.y) - 6} textAnchor="middle" fontSize={10} fill="var(--muted-foreground)">
                        hoje
                      </text>
                    );
                  }}
                />
              )}
            </Bar>
            {media !== null && <ReferenceLine y={media} stroke="var(--chart-5)" strokeDasharray="4 4" strokeWidth={1.5} />}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
