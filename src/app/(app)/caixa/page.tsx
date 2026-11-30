import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { AbrirCaixaForm } from "@/features/caixa/components/abrir-caixa-form";
import { CaixaAberto } from "@/features/caixa/components/caixa-aberto";
import { Diferenca } from "@/features/caixa/components/diferenca";
import { getCaixaAberto, getFechamentos, getMovimentos, getResumoCaixa } from "@/features/caixa/queries";
import { exigirLoja } from "@/lib/auth";
import { formatDataHora } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { SEGMENTO_INFO } from "@/lib/segmentos";

export const metadata: Metadata = { title: "Caixa" };

export default function CaixaPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-10">
      <Suspense fallback={<CaixaCarregando />}>
        <CaixaAtual />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}>
        <Historico />
      </Suspense>
    </div>
  );
}

async function CaixaAtual() {
  const { loja, usuario } = await exigirLoja();
  const caixa = await getCaixaAberto(loja.id, usuario.id);

  if (!caixa) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Caixa" description="Seu caixa está fechado. Abra para começar a vender." className="mb-0" />
        <div className="max-w-md rounded-2xl border bg-card p-6 shadow-card">
          <AbrirCaixaForm />
        </div>
      </div>
    );
  }

  const [resumo, movimentos] = await Promise.all([getResumoCaixa(caixa.id), getMovimentos(caixa.id)]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Caixa aberto" className="mb-0" />
      <CaixaAberto caixa={caixa} resumo={resumo} movimentos={movimentos} rotuloFuncionario={SEGMENTO_INFO[loja.segmento].operadorLabel} />
    </div>
  );
}

async function Historico() {
  const { loja } = await exigirLoja();
  const fechamentos = await getFechamentos(loja.id);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold tracking-tight">Histórico de fechamentos</h2>
      {fechamentos.length === 0 ? (
        <div className="rounded-2xl border bg-card">
          <EmptyState illustration="cupom" title="Nenhum caixa fechado ainda" description="Os fechamentos aparecem aqui, com o valor contado e a diferença." className="py-10" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Nº</TableHead>
                  <TableHead>Operador</TableHead>
                  <TableHead>Fechado em</TableHead>
                  <TableHead className="text-right">Vendido</TableHead>
                  <TableHead className="text-right">Esperado</TableHead>
                  <TableHead className="text-right">Contado</TableHead>
                  <TableHead className="pr-5 text-right">Diferença</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fechamentos.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="num pl-5 font-medium">{c.numero}</TableCell>
                    <TableCell>{c.operador}</TableCell>
                    <TableCell className="num text-muted-foreground">{c.fechado_em ? formatDataHora(c.fechado_em) : "—"}</TableCell>
                    <TableCell className="num text-right">{formatBRL(c.total_vendido)}</TableCell>
                    <TableCell className="num text-right">{formatBRL(c.esperado_centavos ?? 0)}</TableCell>
                    <TableCell className="num text-right">{formatBRL(c.contado_centavos ?? 0)}</TableCell>
                    <TableCell className="pr-5 text-right">
                      <Diferenca valor={c.diferenca_centavos ?? 0} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </section>
  );
}

function CaixaCarregando() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-9 w-48" />
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}
