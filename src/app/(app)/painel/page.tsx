import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { RevenueByDay } from "@/components/charts/revenue-by-day";
import { PageHeader } from "@/components/layout/page-header";
import { Delta } from "@/components/shared/delta";
import { Money } from "@/components/shared/money";
import { StatCard } from "@/components/shared/stat-card";
import { formatBRL } from "@/lib/money";
import { formatInteiro, formatPercent } from "@/lib/format";
import { NOVEMBRO, RESUMO } from "@/app/design/_data";

export const metadata: Metadata = { title: "Painel" };

export default function PainelPage() {
  const ticket = Math.round(RESUMO.faturamento / RESUMO.vendas);
  const ticketAnterior = Math.round(RESUMO.faturamentoAnterior / RESUMO.vendasAnterior);
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={`Novembro: ${formatBRL(RESUMO.faturamento, { semCentavos: true })} em ${formatInteiro(RESUMO.vendas)} vendas`}
        description="Comparado com 1 a 29 de outubro."
        actions={<Badge variant="secondary">Dados de exemplo</Badge>}
        className="mb-0"
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Faturamento"
          value={formatBRL(RESUMO.faturamento)}
          delta={<Delta atual={RESUMO.faturamento} anterior={RESUMO.faturamentoAnterior} />}
        />
        <StatCard label="Vendas" value={formatInteiro(RESUMO.vendas)} delta={<Delta atual={RESUMO.vendas} anterior={RESUMO.vendasAnterior} />} />
        <StatCard label="Ticket médio" value={formatBRL(ticket)} delta={<Delta atual={ticket} anterior={ticketAnterior} />} />
        <StatCard
          label="Lucro bruto"
          value={formatBRL(RESUMO.lucro)}
          delta={<Delta atual={RESUMO.lucro} anterior={RESUMO.lucroAnterior} />}
          hint={`margem ${formatPercent(RESUMO.lucro / RESUMO.faturamento)}`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card">
          <h2 className="text-sm font-medium text-muted-foreground">Faturamento por dia</h2>
          <RevenueByDay data={NOVEMBRO} mes="novembro" />
        </div>
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card">
          <h2 className="text-sm font-medium text-muted-foreground">Caixa de hoje</h2>
          <ul className="flex flex-col divide-y text-sm">
            <li className="flex justify-between py-2.5"><span>Fundo de troco</span><Money value={20000} /></li>
            <li className="flex justify-between py-2.5"><span>Vendas em dinheiro</span><Money value={184520} flow /></li>
            <li className="flex justify-between py-2.5"><span>Suprimentos</span><Money value={5000} flow /></li>
            <li className="flex justify-between py-2.5"><span>Sangrias</span><Money value={-35000} flow /></li>
            <li className="flex justify-between py-2.5 font-semibold"><span>Esperado na gaveta</span><Money value={174520} /></li>
          </ul>
        </div>
      </div>
    </div>
  );
}
