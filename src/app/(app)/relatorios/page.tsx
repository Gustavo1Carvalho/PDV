import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MonthComparison } from "@/components/charts/month-comparison";
import { RevenueByDay } from "@/components/charts/revenue-by-day";
import { PageHeader } from "@/components/layout/page-header";
import { Delta } from "@/components/shared/delta";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { StatCard } from "@/components/shared/stat-card";
import { AcoesRelatorio, SeletorMes } from "@/features/relatorios/components/acoes";
import { acumulado, mesDaUrl, mesesDisponiveis } from "@/features/relatorios/mes";
import { getRelatorioMes, type ProdutoMes, type RelatorioMes } from "@/features/relatorios/queries";
import { exigirLoja, temPapel } from "@/lib/auth";
import { capitalizar, diaSP, formatDiaHora, formatInteiro, formatMes, formatPercent } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME, FORMAS } from "@/lib/pagamentos";
import { formatQuantidade } from "@/lib/quantity";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Relatórios" };

export default function RelatoriosPage({ searchParams }: PageProps<"/relatorios">) {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <Suspense fallback={<Carregando />}>
        <Relatorio searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** "45 min", "2 h", "3 dias": tempo entre a venda e o cancelamento. */
function tempoDepois(de: string, ate: string) {
  const min = Math.round((new Date(ate).getTime() - new Date(de).getTime()) / 60000);
  if (min < 120) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} dias`;
}

/** Litros do mês sem casas decimais: "70.904 L". */
const litrosInteiros = (l: number) => `${formatInteiro(Math.round(l))} L`;
/** Fração como "12,3%"; abaixo de 0,1% mostra "menos de 0,1%" em vez de "0,0%". */
const parte = (v: number, total: number) => (v > 0 && v / total < 0.001 ? "menos de 0,1%" : formatPercent(v / total));

const FUNCAO_NOME = { frentista: "Frentista", vendedor: "Vendedor", entregador: "Entregador", operador: "Operador" } as const;

async function Relatorio({ searchParams }: Pick<PageProps<"/relatorios">, "searchParams">) {
  const [{ loja }, params] = await Promise.all([exigirLoja(), searchParams]);
  if (!temPapel(loja.papel, "gerente")) {
    return (
      <>
        <PageHeader title="Relatórios" className="mb-0" />
        <EmptyState
          illustration="cupom"
          title="Os relatórios são para gerente e dono"
          description="Suas vendas e o seu caixa estão em Vendas e no Caixa."
          action={
            <Link href="/vendas" className="text-sm font-medium underline underline-offset-4">
              Ver minhas vendas
            </Link>
          }
        />
      </>
    );
  }

  // Depois do primeiro acesso ao banco (a página já é dinâmica): pode usar o relógio.
  const atual = diaSP().slice(0, 7);
  const mes = mesDaUrl(params.mes, atual);
  const r = await getRelatorioMes(loja.id, mes);
  const nomeMes = formatMes(mes);
  const posto = loja.segmento === "posto";
  const distribuidora = loja.segmento === "distribuidora";

  return (
    <>
      <PageHeader
        title={`Relatório de ${nomeMes}`}
        description={<Periodo r={r} />}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <SeletorMes mes={mes} meses={mesesDisponiveis(r.primeiro_mes, atual)} />
            <AcoesRelatorio mes={mes} />
          </div>
        }
        className="mb-0"
      />
      <p className="hidden text-sm text-muted-foreground print:block">{loja.nome}</p>

      {r.resumo.vendas === 0 && r.resumo.canceladas === 0 ? (
        <EmptyState illustration="cupom" title={`Nenhuma venda em ${nomeMes}`} description="Escolha outro mês no seletor acima." />
      ) : (
        <>
          <Resumo r={r} posto={posto} distribuidora={distribuidora} />
          <Graficos r={r} />
          <div className="grid gap-3 lg:grid-cols-2">
            <PorForma r={r} />
            <Pessoas r={r} posto={posto} />
          </div>
          <Produtos r={r} />
          {posto && r.combustiveis.length > 0 && <Combustiveis r={r} />}
          <Cancelamentos r={r} />
          <Notas r={r} />
        </>
      )}
    </>
  );
}

function Periodo({ r }: { r: RelatorioMes }) {
  const anterior = formatMes(r.anterior.mes, { comAno: false });
  if (!r.em_andamento) return <>Mês completo · comparado com {anterior} inteiro</>;
  return (
    <>
      Mês em andamento, até hoje (dia {r.ate_dia}) · comparado com {anterior} até {formatDiaHora(r.anterior.ate)}
    </>
  );
}

// ── Resumo ────────────────────────────────────────────────────────────────────

function Resumo({ r, posto, distribuidora }: { r: RelatorioMes; posto: boolean; distribuidora: boolean }) {
  const { resumo: a, anterior: b } = r;
  const ticket = a.vendas ? Math.round(a.total / a.vendas) : 0;
  const ticketAnt = b.vendas ? Math.round(b.total / b.vendas) : 0;
  const base = a.subtotal - a.descontos;
  const margem = base > 0 ? a.lucro / base : null;
  const litros = r.combustiveis.reduce((s, c) => s + c.litros, 0);
  const vsAnterior = <span>vs. {formatMes(b.mes, { comAno: false })}</span>;

  return (
    <section className="flex flex-col gap-3" aria-label="Resumo do mês">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Vendido no mês"
          value={formatBRL(a.total)}
          delta={<Delta atual={a.total} anterior={b.total} />}
          hint={vsAnterior}
          extra={
            b.dias !== null &&
            b.dias !== r.dias && (
              <>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    Por dia <span className="num font-medium text-foreground">{formatBRL(Math.round(a.total / r.dias))}</span>
                  </span>
                  {b.total > 0 && <Delta atual={a.total / r.dias} anterior={b.total / b.dias} />}
                </span>
                <span>
                  {capitalizar(formatMes(b.mes, { comAno: false }))} teve {b.dias} dias; {formatMes(r.mes, { comAno: false })}, {r.dias}.
                </span>
              </>
            )
          }
        />
        <StatCard label="Vendas" value={formatInteiro(a.vendas)} delta={<Delta atual={a.vendas} anterior={b.vendas} />} />
        <StatCard label="Ticket médio" value={formatBRL(ticket)} delta={a.vendas ? <Delta atual={ticket} anterior={ticketAnt} /> : undefined} />
        <StatCard
          label="Lucro bruto"
          value={formatBRL(a.lucro)}
          delta={<Delta atual={a.lucro} anterior={b.lucro} />}
          hint={margem !== null && <span>margem {formatPercent(margem)}</span>}
        />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Descontos dados"
          value={formatBRL(a.descontos)}
          delta={a.descontos || b.descontos ? <Delta atual={a.descontos} anterior={b.descontos} invertido /> : undefined}
          hint={a.subtotal > 0 && <span>{parte(a.descontos, a.subtotal)} das vendas</span>}
        />
        <StatCard
          label="Vendas canceladas"
          value={formatInteiro(a.canceladas)}
          delta={a.canceladas || b.canceladas ? <Delta atual={a.canceladas} anterior={b.canceladas} invertido /> : undefined}
          hint={a.canceladas > 0 && <span>{formatBRL(a.total_cancelado)}</span>}
        />
        <StatCard
          label="Vendido a prazo"
          value={formatBRL(r.fiado.vendido)}
          hint={<span>recebido no mês {formatBRL(r.fiado.recebido)}</span>}
        />
        {posto ? (
          <StatCard label="Litros vendidos" value={litrosInteiros(litros)} />
        ) : distribuidora ? (
          <StatCard
            label="Entregas"
            value={formatInteiro(r.entregas.vendas)}
            hint={<span>{formatBRL(r.entregas.total)} · taxas {formatBRL(r.entregas.taxas)}</span>}
          />
        ) : (
          <StatCard
            label="A prazo em aberto hoje"
            value={formatBRL(r.fiado.em_aberto)}
            hint={<span>{r.fiado.clientes_devendo === 1 ? "1 cliente devendo" : `${formatInteiro(r.fiado.clientes_devendo)} clientes devendo`}</span>}
          />
        )}
      </div>
    </section>
  );
}

// ── Gráficos ──────────────────────────────────────────────────────────────────

function Graficos({ r }: { r: RelatorioMes }) {
  const nome = formatMes(r.mes, { comAno: false });
  const nomeAnterior = formatMes(r.anterior.mes, { comAno: false });
  const hoje = r.em_andamento ? r.ate_dia : undefined;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Cartao titulo="Vendas por dia">
        <RevenueByDay data={r.por_dia.map((d) => ({ dia: d.dia, faturamento: d.total }))} mes={nome} parcial={hoje} />
        <details className="mt-1 text-sm print:hidden">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Ver em tabela</summary>
          <table className="mt-2 w-full text-sm">
            <caption className="sr-only">Vendas por dia de {nome}</caption>
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-1.5 font-medium">Dia</th>
                <th scope="col" className="py-1.5 text-right font-medium">Vendas</th>
                <th scope="col" className="py-1.5 text-right font-medium">Vendido</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {r.por_dia.map((d) => (
                <tr key={d.dia}>
                  <th scope="row" className="py-1 text-left font-normal">
                    {d.dia}
                    {d.dia === hoje && <span className="text-muted-foreground"> (hoje, parcial)</span>}
                  </th>
                  <td className="num py-1 text-right">{formatInteiro(d.vendas)}</td>
                  <td className="num py-1 text-right">{formatBRL(d.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </Cartao>
      <Cartao titulo="Acumulado no mês">
        <MonthComparison data={acumulado(r.por_dia, r.anterior_por_dia)} labels={{ atual: capitalizar(nome), anterior: capitalizar(nomeAnterior) }} />
      </Cartao>
    </div>
  );
}

// ── Formas e pessoas ──────────────────────────────────────────────────────────

function PorForma({ r }: { r: RelatorioMes }) {
  const total = Math.max(1, FORMAS.reduce((s, f) => s + (r.por_forma[f] ?? 0), 0));
  const maior = Math.max(1, ...FORMAS.map((f) => r.por_forma[f] ?? 0));
  return (
    <Cartao titulo="Formas de pagamento">
      <ul className="flex flex-col gap-3 pt-1 text-sm">
        {FORMAS.map((f) => {
          const v = r.por_forma[f] ?? 0;
          return (
            <li key={f} className="flex flex-col gap-1.5">
              <span className="flex justify-between gap-2">
                <span>{FORMA_NOME[f]}</span>
                <span className="flex gap-3">
                  <span className="num text-muted-foreground">{formatPercent(v / total)}</span>
                  <span className="num w-28 text-right font-medium">{formatBRL(v)}</span>
                </span>
              </span>
              <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <span className="block h-full rounded-full bg-foreground/25" style={{ width: `${(v / maior) * 100}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}

function Pessoas({ r, posto }: { r: RelatorioMes; posto: boolean }) {
  return (
    <Cartao titulo="Por pessoa">
      <Tabela
        legenda="Vendas por operador de caixa"
        colunas={["Operador de caixa", "Vendas", "Vendido", "Parte"]}
        linhas={r.operadores.map((o) => [o.nome, formatInteiro(o.vendas), formatBRL(o.total), formatPercent(r.resumo.total ? o.total / r.resumo.total : 0)])}
      />
      {r.funcionarios.length > 0 && (
        <Tabela
          legenda={posto ? "Vendas por frentista" : "Vendas por vendedor ou entregador"}
          colunas={[posto ? "Frentista" : "Vendedor / entregador", "Vendas", "Vendido", "Parte"]}
          linhas={[
            ...r.funcionarios.map((f) => [
              <span key="n" className="flex flex-col">
                {f.nome}
                <span className="text-xs text-muted-foreground">{FUNCAO_NOME[f.funcao]}</span>
              </span>,
              formatInteiro(f.vendas),
              formatBRL(f.total),
              formatPercent(r.resumo.total ? f.total / r.resumo.total : 0),
            ]),
            ...(r.sem_funcionario.vendas > 0
              ? [
                  [
                    <span key="n" className="text-muted-foreground">
                      {posto ? "Sem frentista (vendas no caixa)" : "Sem vendedor (vendas no caixa)"}
                    </span>,
                    formatInteiro(r.sem_funcionario.vendas),
                    formatBRL(r.sem_funcionario.total),
                    formatPercent(r.resumo.total ? r.sem_funcionario.total / r.resumo.total : 0),
                  ],
                ]
              : []),
          ]}
          className="mt-3"
        />
      )}
    </Cartao>
  );
}

// ── Produtos ──────────────────────────────────────────────────────────────────

function Produtos({ r }: { r: RelatorioMes }) {
  return (
    <Cartao titulo="Produtos mais vendidos">
      <Tabs defaultValue="valor">
        <TabsList className="w-fit print:hidden">
          <TabsTrigger value="valor">Por valor</TabsTrigger>
          <TabsTrigger value="quantidade">Por quantidade</TabsTrigger>
        </TabsList>
        <TabsContent value="valor">
          <TabelaProdutos produtos={r.produtos_valor} legenda="Os 10 produtos que mais venderam em reais" />
        </TabsContent>
        <TabsContent value="quantidade">
          <TabelaProdutos produtos={r.produtos_quantidade} legenda="Os 10 produtos vendidos por unidade que mais saíram" />
          <p className="mt-2 text-xs text-muted-foreground">Só produtos vendidos por unidade (quilo e litro ficam na lista por valor). Caixa fechada conta as unidades.</p>
        </TabsContent>
      </Tabs>
    </Cartao>
  );
}

function TabelaProdutos({ produtos, legenda }: { produtos: ProdutoMes[]; legenda: string }) {
  if (!produtos.length) return <p className="py-2 text-sm text-muted-foreground">Nenhum produto neste mês.</p>;
  return (
    <Tabela
      legenda={legenda}
      colunas={["Produto", "Quantidade", "Vendido", "Lucro bruto"]}
      linhas={produtos.map((p, i) => [
        <span key="n" className="flex items-center gap-2">
          <span className="num w-5 text-xs text-muted-foreground">{i + 1}</span>
          <span className="min-w-0">{p.nome}</span>
          {p.sem_custo && <Badge variant="outline">sem custo</Badge>}
        </span>,
        p.unidade === "L" ? litrosInteiros(p.quantidade) : formatQuantidade(Math.round(p.quantidade * 1000), p.unidade),
        formatBRL(p.total),
        <span key="l" className="flex flex-col items-end">
          <Money value={p.lucro} />
          {p.total > 0 && <span className="text-xs text-muted-foreground">{formatPercent(p.lucro / p.total)}</span>}
        </span>,
      ])}
    />
  );
}

function Combustiveis({ r }: { r: RelatorioMes }) {
  return (
    <Cartao titulo="Combustíveis">
      <Tabela
        legenda="Combustíveis vendidos no mês"
        colunas={["Combustível", "Litros", "Vendido", "Preço médio / L"]}
        linhas={r.combustiveis.map((c) => [
          c.nome,
          litrosInteiros(c.litros),
          formatBRL(c.total),
          c.litros > 0 ? formatBRL(Math.round(c.total / c.litros)) : "—",
        ])}
      />
    </Cartao>
  );
}

// ── Cancelamentos ─────────────────────────────────────────────────────────────

function Cancelamentos({ r }: { r: RelatorioMes }) {
  const { canceladas, total_cancelado: total } = r.resumo;
  const suspeitos = r.cancelamentos.filter((c) => c.dinheiro && c.tardio);
  // os suspeitos primeiro, depois os outros (cada grupo do mais recente para o mais antigo)
  const lista = [...suspeitos, ...r.cancelamentos.filter((c) => !(c.dinheiro && c.tardio))];
  return (
    <Cartao
      titulo="Vendas canceladas"
      acao={canceladas > 0 && <span className="num text-xs text-muted-foreground">{formatInteiro(canceladas)} · {formatBRL(total)}</span>}
    >
      {canceladas === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">Nenhuma venda cancelada neste mês.</p>
      ) : (
        <>
          <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
            <Tabela
              legenda="Cancelamentos por motivo"
              colunas={["Motivo", "Vendas", "Valor"]}
              linhas={r.cancel_motivos.map((m) => [m.motivo, formatInteiro(m.vendas), formatBRL(m.total)])}
            />
            <Tabela
              legenda="Cancelamentos por quem cancelou"
              colunas={["Quem cancelou", "Vendas", "Valor"]}
              linhas={r.cancel_por.map((p) => [p.nome, formatInteiro(p.vendas), formatBRL(p.total)])}
            />
          </div>
          {suspeitos.length > 0 && (
            <p className="mt-2 flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-pretty text-warning">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              {suspeitos.length === 1
                ? "1 venda em dinheiro foi cancelada mais de 30 minutos depois de feita"
                : `${formatInteiro(suspeitos.length)} vendas em dinheiro foram canceladas mais de 30 minutos depois de feitas`}{" "}
              ({formatBRL(suspeitos.reduce((s, c) => s + c.total, 0))}). {suspeitos.length === 1 ? "Ela está" : "Elas estão"} no topo da lista: confira com quem cancelou.
            </p>
          )}
          <ul className="mt-1 flex flex-col divide-y text-sm" aria-label="Vendas canceladas">
            {lista.map((c) => {
              const suspeito = c.dinheiro && c.tardio;
              return (
                <li
                  key={c.venda_id}
                  className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5", suspeito && "-mx-2 rounded-lg border-l-2 border-warning bg-warning-soft/50 px-2")}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="flex flex-wrap items-center gap-2">
                      <Link href={`/vendas/${c.venda_id}`} className="font-medium underline-offset-4 hover:underline">
                        Venda nº {c.numero}
                      </Link>
                      {suspeito && (
                        <Badge variant="outline" className="border-warning/40 text-warning">
                          Dinheiro · cancelada {tempoDepois(c.criada_em, c.cancelada_em)} depois
                        </Badge>
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDiaHora(c.criada_em)} · cancelada por {c.por} em {formatDiaHora(c.cancelada_em)}
                    </span>
                    <span className="text-pretty">{c.motivo}</span>
                  </span>
                  <span className="num font-medium">{formatBRL(c.total)}</span>
                </li>
              );
            })}
          </ul>
          {canceladas > r.cancelamentos.length && (
            <p className="text-xs text-muted-foreground">
              Mostrando as {r.cancelamentos.length} mais recentes. Todas estão na planilha do mês.
            </p>
          )}
        </>
      )}
    </Cartao>
  );
}

function Notas({ r }: { r: RelatorioMes }) {
  return (
    <div className="flex flex-col gap-2 text-xs text-pretty text-muted-foreground">
      {r.sem_custo.itens > 0 && (
        <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-warning">
          <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {formatBRL(r.sem_custo.total)} em produtos vendidos sem custo cadastrado ({formatInteiro(r.sem_custo.itens)} itens). O lucro desses itens aparece maior do
          que é: cadastre o custo em Produtos.
        </p>
      )}
      <p>
        Lucro bruto = vendas dos produtos − descontos − custo das mercadorias (o custo de cada item é o do dia da venda). Não inclui taxas de entrega nem as
        despesas da loja (aluguel, salários, impostos). Vendas canceladas não entram nos totais.
      </p>
    </div>
  );
}

// ── Peças ─────────────────────────────────────────────────────────────────────

function Cartao({ titulo, acao, children }: { titulo: string; acao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card print:break-inside-avoid print:shadow-none">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  );
}

/** Tabela simples: 1ª coluna é o nome (cabeçalho da linha); as outras, números à direita. */
function Tabela({ legenda, colunas, linhas, className }: { legenda: string; colunas: string[]; linhas: React.ReactNode[][]; className?: string }) {
  return (
    <div className={cn("relative min-w-0 overflow-x-auto", className)}>
      <table className="w-full text-sm">
        <caption className="sr-only">{legenda}</caption>
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            {colunas.map((c, i) => (
              <th key={c} scope="col" className={i === 0 ? "py-2 text-left font-medium" : "py-2 pl-3 text-right font-medium"}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {linhas.map((l, i) => (
            <tr key={i}>
              {l.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="py-2 text-left font-normal">
                    {c}
                  </th>
                ) : (
                  <td key={j} className="num py-2 pl-3 text-right whitespace-nowrap">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Carregando() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-10 w-2/3" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}
