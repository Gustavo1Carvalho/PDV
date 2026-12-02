import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeftIcon, BanIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Money } from "@/components/shared/money";
import { CancelarVenda } from "@/features/vendas/components/cancelar-venda";
import { Reimprimir } from "@/features/vendas/components/reimprimir";
import { getVendaDetalhe } from "@/features/vendas/queries";
import { exigirLoja, temPapel } from "@/lib/auth";
import { formatDataHora, formatDiaHora } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME } from "@/lib/pagamentos";
import { formatQuantidade } from "@/lib/quantity";
import { SEGMENTO_INFO } from "@/lib/segmentos";

export const metadata: Metadata = { title: "Venda" };

export default function VendaPage({ params }: PageProps<"/vendas/[id]">) {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <Suspense fallback={<Carregando />}>
        <Venda params={params} />
      </Suspense>
    </div>
  );
}

async function Venda({ params }: Pick<PageProps<"/vendas/[id]">, "params">) {
  const [{ loja, usuario }, { id }] = await Promise.all([exigirLoja(), params]);
  const v = await getVendaDetalhe(id, {
    lojaId: loja.id,
    userId: usuario.id,
    gerente: temPapel(loja.papel, "gerente"),
    rotuloFuncionario: SEGMENTO_INFO[loja.segmento].operadorLabel,
  });
  if (!v) notFound();
  const c = v.cupom;

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href="/vendas" className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:underline">
          <ArrowLeftIcon className="size-4" /> Vendas
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
              Venda nº {v.numero}
              {v.cancelamento && (
                <Badge variant="outline" className="border-negative/40 text-negative">
                  Cancelada
                </Badge>
              )}
            </h1>
            <p className="num text-sm text-muted-foreground">
              {formatDataHora(c.emitidoEm)} · caixa nº {v.caixa.numero} ({v.caixa.aberto ? "aberto" : "fechado"})
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Reimprimir cupom={c} />
            {v.podeCancelar && <CancelarVenda venda={v} />}
          </div>
        </div>
      </div>

      {v.cancelamento && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-negative/30 bg-negative-soft p-4 text-sm">
          <BanIcon className="mt-0.5 size-5 shrink-0 text-negative" />
          <div className="flex flex-col gap-0.5">
            <p className="font-medium">
              Cancelada por {v.cancelamento.por} em {formatDiaHora(v.cancelamento.em)}
            </p>
            <p className="text-muted-foreground">Motivo: {v.cancelamento.motivo}</p>
            <p className="text-muted-foreground">Esta venda não conta no caixa, no painel nem nos totais. O estoque voltou.</p>
          </div>
        </div>
      )}
      {!v.podeCancelar && !v.cancelamento && v.porQueNao && <p className="text-sm text-muted-foreground">{v.porQueNao}</p>}

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <section className="flex flex-col rounded-2xl border bg-card shadow-card" aria-label="Itens">
          <ul className="flex flex-col divide-y text-sm">
            {c.itens.map((i, n) => (
              <li key={n} className="flex items-start justify-between gap-3 px-5 py-3">
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{i.nome}</span>
                  <span className="num text-xs text-muted-foreground">
                    {formatQuantidade(i.quantidade, i.unidade)} × {formatBRL(i.preco)}
                    {i.detalhe && ` · ${i.detalhe}`}
                  </span>
                </span>
                <Money value={i.total} className="font-medium" />
              </li>
            ))}
          </ul>
          <dl className="flex flex-col gap-1.5 border-t px-5 py-3 text-sm">
            {(c.desconto > 0 || c.taxaEntrega > 0) && <Linha rotulo="Subtotal" valor={c.subtotal} />}
            {c.desconto > 0 && <Linha rotulo="Desconto" valor={-c.desconto} />}
            {c.taxaEntrega > 0 && <Linha rotulo="Taxa de entrega" valor={c.taxaEntrega} />}
            <div className="flex justify-between text-base font-semibold">
              <dt>Total</dt>
              <dd>
                <Money value={c.total} />
              </dd>
            </div>
          </dl>
        </section>

        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 text-sm shadow-card">
            <h2 className="font-medium">Pagamento</h2>
            <ul className="flex flex-col gap-1.5">
              {c.pagamentos.map((p, n) => (
                <li key={n} className="flex flex-col">
                  <span className="flex justify-between">
                    <span>{FORMA_NOME[p.forma]}</span>
                    <Money value={p.valor} />
                  </span>
                  {p.troco > 0 && (
                    <span className="num text-xs text-muted-foreground">
                      recebido {formatBRL(p.recebido)} · troco {formatBRL(p.troco)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 text-sm shadow-card">
            <h2 className="font-medium">Detalhes</h2>
            <dl className="flex flex-col gap-1.5">
              <Info rotulo="Operador" valor={c.operador} />
              {c.funcionario && <Info rotulo={c.funcionario.rotulo} valor={c.funcionario.nome} />}
              <Info rotulo="Cliente" valor={c.cliente ?? "—"} />
              {v.entrega && <Info rotulo="Entrega" valor={c.enderecoEntrega ?? "—"} />}
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="flex justify-between text-muted-foreground">
      <dt>{rotulo}</dt>
      <dd>
        <Money value={valor} />
      </dd>
    </div>
  );
}

function Info({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className="text-right">{valor}</dd>
    </div>
  );
}

function Carregando() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-5 w-20" />
      <Skeleton className="h-9 w-56" />
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Skeleton className="h-80 rounded-2xl" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  );
}
