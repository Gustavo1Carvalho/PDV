import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeftIcon, ChevronRightIcon, ReceiptTextIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { Money } from "@/components/shared/money";
import { StatCard } from "@/components/shared/stat-card";
import { FiltrosVendas } from "@/features/vendas/components/filtros";
import { getOpcoesFiltro, lerFiltros, listarVendas, POR_PAGINA, type FiltrosVendas as Filtros } from "@/features/vendas/queries";
import { exigirLoja, temPapel } from "@/lib/auth";
import { diaSP, formatDia, formatDiaHora, formatHora, formatInteiro } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME } from "@/lib/pagamentos";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Vendas" };

export default function VendasPage({ searchParams }: PageProps<"/vendas">) {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <Suspense fallback={<Carregando />}>
        <Vendas searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Vendas({ searchParams }: Pick<PageProps<"/vendas">, "searchParams">) {
  const [{ loja }, params] = await Promise.all([exigirLoja(), searchParams]);
  const gerente = temPapel(loja.papel, "gerente");
  const filtros = lerFiltros(params);
  const [lista, opcoes] = await Promise.all([listarVendas(loja.id, filtros), getOpcoesFiltro(loja.id, gerente)]);
  const umDia = filtros.de === filtros.ate;
  const ticket = lista.vendas ? Math.round(lista.total / lista.vendas) : 0;
  const periodo = umDia ? formatDia(filtros.de) : `${formatDia(filtros.de)} a ${formatDia(filtros.ate)}`;

  return (
    <>
      <PageHeader
        title="Vendas"
        description={gerente ? "Todas as vendas da loja: detalhe, reimpressão do cupom e cancelamento com motivo." : "As suas vendas: detalhe, reimpressão do cupom e cancelamento."}
        className="mb-0"
      />
      <FiltrosVendas filtros={filtros} hoje={diaSP()} operadores={gerente ? opcoes.operadores : []} clientes={opcoes.clientes} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Vendido" value={formatBRL(lista.total)} hint={<span>{periodo}</span>} className="col-span-2 lg:col-span-1" />
        <StatCard label="Vendas" value={formatInteiro(lista.vendas)} />
        <StatCard label="Ticket médio" value={formatBRL(ticket)} />
        <StatCard
          label="Canceladas"
          value={formatInteiro(lista.canceladas)}
          hint={lista.canceladas ? <span>{formatBRL(lista.total_cancelado)} (não entram no vendido)</span> : undefined}
        />
      </div>

      {lista.linhas.length ? (
        <div className="@container overflow-hidden rounded-2xl border bg-card shadow-card">
          {/* Pouco espaço (celular, tablet em pé): um cartão por venda. */}
          <ul className="divide-y @2xl:hidden" aria-label="Vendas">
            {lista.linhas.map((v) => {
              const cancelada = v.status === "cancelada";
              return (
                <li key={v.venda_id} className={cn("relative flex items-start justify-between gap-3 px-4 py-3", cancelada && "text-muted-foreground")}>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/vendas/${v.venda_id}`}
                        className="num font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                        aria-label={`Venda nº ${v.numero}${cancelada ? ", cancelada" : ""}`}
                      >
                        Nº {v.numero}
                      </Link>
                      <span className="num text-sm text-muted-foreground">{umDia ? formatHora(v.criada_em) : formatDiaHora(v.criada_em)}</span>
                      {cancelada && (
                        <Badge variant="outline" className="border-negative/40 text-negative">
                          Cancelada
                        </Badge>
                      )}
                    </span>
                    <span className="text-sm">{v.formas.map((f) => FORMA_NOME[f]).join(" + ") || "—"}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {v.itens} {v.itens === 1 ? "item" : "itens"}
                      {v.cliente && ` · ${v.cliente}`}
                      {gerente && ` · ${v.operador}`}
                      {v.entrega && " · entrega"}
                    </span>
                  </div>
                  <Money value={v.total} className={cn("shrink-0 text-base font-semibold", cancelada && "line-through decoration-1")} />
                </li>
              );
            })}
          </ul>
          <Table className="@max-2xl:hidden">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Venda</TableHead>
                <TableHead>{umDia ? "Hora" : "Data"}</TableHead>
                {gerente && <TableHead>Operador</TableHead>}
                <TableHead>Pagamento</TableHead>
                <TableHead className="hidden md:table-cell">Cliente</TableHead>
                <TableHead className="pr-5 text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lista.linhas.map((v) => {
                const cancelada = v.status === "cancelada";
                return (
                  <TableRow key={v.venda_id} className={cn("relative", cancelada && "text-muted-foreground")}>
                    <TableCell className="pl-5">
                      <Link
                        href={`/vendas/${v.venda_id}`}
                        className="num font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                        aria-label={`Venda nº ${v.numero}${cancelada ? ", cancelada" : ""}`}
                      >
                        Nº {v.numero}
                      </Link>
                      {cancelada && (
                        <Badge variant="outline" className="ml-2 border-negative/40 text-negative">
                          Cancelada
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="num">{umDia ? formatHora(v.criada_em) : formatDiaHora(v.criada_em)}</TableCell>
                    {gerente && <TableCell>{v.operador}</TableCell>}
                    <TableCell>
                      <span className="flex flex-col">
                        <span>{v.formas.map((f) => FORMA_NOME[f]).join(" + ") || "—"}</span>
                        <span className="text-xs text-muted-foreground">
                          {v.itens} {v.itens === 1 ? "item" : "itens"} · caixa nº {v.caixa_numero}
                          {v.entrega && " · entrega"}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{v.cliente ?? "—"}</TableCell>
                    <TableCell className="pr-5 text-right">
                      <Money value={v.total} className={cn("font-medium", cancelada && "line-through decoration-1")} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {(filtros.pagina > 0 || lista.tem_mais) && (
            <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm">
              <span className="text-muted-foreground">
                {filtros.pagina * POR_PAGINA + 1}–{filtros.pagina * POR_PAGINA + lista.linhas.length}
              </span>
              <div className="flex gap-2">
                {filtros.pagina > 0 && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={endereco(filtros, filtros.pagina - 1)} scroll={false}>
                      <ChevronLeftIcon /> Anteriores
                    </Link>
                  </Button>
                )}
                {lista.tem_mais && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={endereco(filtros, filtros.pagina + 1)} scroll={false}>
                      Próximas <ChevronRightIcon />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-2xl border bg-card px-6 py-12 text-center shadow-card">
          <ReceiptTextIcon className="size-8 text-muted-foreground" />
          <p className="font-medium">Nenhuma venda neste filtro</p>
          <p className="text-sm text-muted-foreground">Mude o período ou limpe os filtros.</p>
        </div>
      )}
    </>
  );
}

function endereco(f: Filtros, pagina: number) {
  const qs = new URLSearchParams();
  qs.set("de", f.de);
  qs.set("ate", f.ate);
  if (f.operador) qs.set("operador", f.operador);
  if (f.forma) qs.set("forma", f.forma);
  if (f.cliente) qs.set("cliente", f.cliente);
  if (f.situacao) qs.set("situacao", f.situacao);
  if (pagina) qs.set("pagina", String(pagina));
  return `/vendas?${qs.toString()}`;
}

function Carregando() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-9 w-96 max-w-full rounded-lg" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-96 rounded-2xl" />
    </div>
  );
}
