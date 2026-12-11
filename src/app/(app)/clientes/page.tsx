import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeftIcon, ChevronRightIcon, UsersIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { Money } from "@/components/shared/money";
import { StatCard } from "@/components/shared/stat-card";
import { DIAS_ATRASO_FIADO } from "@/features/clientes/cobranca";
import { NovoCliente } from "@/features/clientes/components/cliente-form";
import { CobrarWhatsapp } from "@/features/clientes/components/cobrar";
import { FiltrosClientes } from "@/features/clientes/components/filtros";
import { CLIENTES_POR_PAGINA, getChavePix, lerFiltrosClientes, listarClientes, type FiltrosClientes as Filtros, type LinhaCliente } from "@/features/clientes/queries";
import { exigirLoja, temPapel } from "@/lib/auth";
import { formatarDocumento, formatarTelefone } from "@/lib/br";
import { formatData, formatInteiro } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Clientes" };

export default function ClientesPage({ searchParams }: PageProps<"/clientes">) {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <Suspense fallback={<Carregando />}>
        <Clientes searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Clientes({ searchParams }: Pick<PageProps<"/clientes">, "searchParams">) {
  const [{ loja }, params] = await Promise.all([exigirLoja(), searchParams]);
  const gerente = temPapel(loja.papel, "gerente");
  const filtros = lerFiltrosClientes(params);
  const [lista, chavePix] = await Promise.all([listarClientes(loja.id, filtros), getChavePix(loja.id)]);
  const filtrado = !!filtros.busca || filtros.situacao !== "ativos";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Clientes" description="Cadastro, conta a prazo (fiado) e recebimentos." className="mb-0" />
        <NovoCliente gerente={gerente} />
      </div>
      <FiltrosClientes filtros={filtros} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="A receber" value={formatBRL(lista.total_aberto)} hint={<span>{filtrado ? "neste filtro" : "tudo o que os clientes devem"}</span>} className="col-span-2 lg:col-span-1" />
        <StatCard
          label="Clientes devendo"
          value={formatInteiro(lista.devendo)}
          hint={
            lista.atrasados > 0 ? (
              <Link href="/clientes?situacao=atrasados" className="font-medium text-warning underline-offset-4 hover:underline">
                {formatInteiro(lista.atrasados)} há {DIAS_ATRASO_FIADO}+ dias sem pagar
              </Link>
            ) : undefined
          }
        />
        <StatCard label={filtros.situacao === "inativos" ? "Clientes inativos" : "Clientes"} value={formatInteiro(lista.clientes)} />
      </div>

      {lista.linhas.length ? (
        <div className="@container overflow-hidden rounded-2xl border bg-card shadow-card">
          {/* Pouco espaço (celular, tablet em pé): um cartão por cliente. Do tablet deitado para cima: tabela. */}
          <ul className="divide-y @2xl:hidden" aria-label="Clientes">
            {lista.linhas.map((c) => (
              <CartaoCliente key={c.id} c={c} loja={loja.nome} chavePix={chavePix} />
            ))}
          </ul>
          <Table className="@max-2xl:hidden">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-3 sm:pl-5">Cliente</TableHead>
                <TableHead className="hidden md:table-cell">Telefone</TableHead>
                <TableHead className="hidden lg:table-cell">Última compra a prazo</TableHead>
                <TableHead className="hidden sm:table-cell text-right">Limite</TableHead>
                <TableHead className="text-right">Em aberto</TableHead>
                <TableHead className="pr-3 sm:w-28 sm:pr-5">
                  <span className="sr-only">Cobrar</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lista.linhas.map((c) => (
                <Linha key={c.id} c={c} loja={loja.nome} chavePix={chavePix} />
              ))}
            </TableBody>
          </Table>
          {(filtros.pagina > 0 || lista.tem_mais) && (
            <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm">
              <span className="text-muted-foreground">
                {filtros.pagina * CLIENTES_POR_PAGINA + 1}–{filtros.pagina * CLIENTES_POR_PAGINA + lista.linhas.length}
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
                      Próximos <ChevronRightIcon />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-2xl border bg-card px-6 py-12 text-center shadow-card">
          <UsersIcon className="size-8 text-muted-foreground" />
          <p className="font-medium">
            {filtros.busca
              ? "Nenhum cliente encontrado"
              : filtros.situacao === "devendo"
                ? "Ninguém devendo"
                : filtros.situacao === "atrasados"
                  ? `Ninguém há ${DIAS_ATRASO_FIADO}+ dias sem pagar`
                  : filtros.situacao === "inativos"
                    ? "Nenhum cliente inativo"
                    : "Nenhum cliente ainda"}
          </p>
          <p className="text-sm text-muted-foreground">
            {filtros.busca ? "Confira o nome, telefone ou CPF/CNPJ." : filtros.situacao === "ativos" ? "Cadastre aqui ou na tela de venda." : "Tudo em dia."}
          </p>
        </div>
      )}
    </>
  );
}

function CartaoCliente({ c, loja, chavePix }: { c: LinhaCliente; loja: string; chavePix: string | null }) {
  const atrasado = c.saldo > 0 && (c.dias_sem_pagar ?? 0) >= DIAS_ATRASO_FIADO;
  return (
    <li className={cn("relative flex flex-col gap-3 px-4 py-3.5", !c.ativo && "text-muted-foreground")}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link
            href={`/clientes/${c.id}`}
            className="truncate text-base font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
            aria-label={`Cliente ${c.nome}${c.saldo > 0 ? `, deve ${formatBRL(c.saldo)}` : ""}`}
          >
            {c.nome}
          </Link>
          <span className="num text-sm text-muted-foreground">
            {c.telefone ? formatarTelefone(c.telefone) : "sem telefone"}
            {!c.ativo && " · inativo"}
          </span>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
          {c.saldo > 0 ? (
            <>
              <Money value={c.saldo} className="text-lg font-semibold" />
              {atrasado && <span className="rounded-md bg-warning-soft px-1.5 text-xs font-medium text-warning">{c.dias_sem_pagar} dias sem pagar</span>}
              {c.limite != null && c.saldo > c.limite && <span className="text-xs font-medium text-warning">acima do limite</span>}
            </>
          ) : c.saldo < 0 ? (
            <span className="text-xs text-muted-foreground">crédito de {formatBRL(-c.saldo)}</span>
          ) : (
            <span className="text-sm text-muted-foreground">em dia</span>
          )}
        </div>
      </div>
      {/* acima do link que cobre o cartão todo */}
      {c.saldo > 0 && <CobrarWhatsapp cliente={c} loja={loja} chavePix={chavePix} className="relative z-10 w-full" />}
    </li>
  );
}

function Linha({ c, loja, chavePix }: { c: LinhaCliente; loja: string; chavePix: string | null }) {
  const atrasado = c.saldo > 0 && (c.dias_sem_pagar ?? 0) >= DIAS_ATRASO_FIADO;
  return (
    <TableRow className={cn("relative", !c.ativo && "text-muted-foreground")}>
      <TableCell className="pl-3 sm:pl-5">
        <Link
          href={`/clientes/${c.id}`}
          className="font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
          aria-label={`Cliente ${c.nome}${c.saldo > 0 ? `, deve ${formatBRL(c.saldo)}` : ""}`}
        >
          {c.nome}
        </Link>
        {!c.ativo && (
          <Badge variant="outline" className="ml-2">
            Inativo
          </Badge>
        )}
        {c.documento && <span className="num block text-xs text-muted-foreground">{formatarDocumento(c.documento)}</span>}
      </TableCell>
      <TableCell className="num hidden md:table-cell">{c.telefone ? formatarTelefone(c.telefone) : "—"}</TableCell>
      <TableCell className="num hidden lg:table-cell">{c.ultima_compra ? formatData(c.ultima_compra) : "—"}</TableCell>
      <TableCell className="num hidden sm:table-cell text-right text-muted-foreground">{c.limite == null ? "—" : formatBRL(c.limite)}</TableCell>
      <TableCell className="text-right">
        {c.saldo > 0 ? (
          <span className="flex flex-col items-end">
            <Money value={c.saldo} className="font-medium" />
            {atrasado && <span className="rounded-md bg-warning-soft px-1.5 text-xs font-medium text-warning">{c.dias_sem_pagar} dias sem pagar</span>}
            {c.limite != null && c.saldo > c.limite && <span className="text-xs font-medium text-warning">acima do limite</span>}
          </span>
        ) : c.saldo < 0 ? (
          <span className="text-xs text-muted-foreground">crédito de {formatBRL(-c.saldo)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="pr-3 sm:pr-5">
        {/* acima do link que cobre a linha toda */}
        <CobrarWhatsapp cliente={c} loja={loja} chavePix={chavePix} compacto className="relative z-10" />
      </TableCell>
    </TableRow>
  );
}

function endereco(f: Filtros, pagina: number) {
  const qs = new URLSearchParams();
  if (f.busca) qs.set("busca", f.busca);
  if (f.situacao !== "ativos") qs.set("situacao", f.situacao);
  if (pagina) qs.set("pagina", String(pagina));
  const s = qs.toString();
  return s ? `/clientes?${s}` : "/clientes";
}

function Carregando() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-9 w-96 max-w-full rounded-lg" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-96 rounded-2xl" />
    </div>
  );
}
