"use client";

import { useState } from "react";
import { ChevronRightIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { formatData, formatDataHora, formatHora } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { MOVIMENTO_NOME, valorMovimento } from "@/lib/pagamentos";
import type { Fechamento } from "../queries";
import { ResultadoFechamento } from "./caixa-aberto";
import { Diferenca } from "./diferenca";

/** Tabela dos últimos fechamentos; clicar numa linha abre o detalhe do caixa. */
export function HistoricoFechamentos({ fechamentos, rotuloFuncionario }: { fechamentos: Fechamento[]; rotuloFuncionario: string }) {
  const [aberto, setAberto] = useState<Fechamento | null>(null);

  return (
    <>
      <div className="@container overflow-hidden rounded-2xl border bg-card shadow-card">
        {/* Pouco espaço (celular, tablet em pé): um cartão por caixa fechado. */}
        <ul className="divide-y @2xl:hidden" aria-label="Caixas fechados">
          {fechamentos.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none focus-visible:bg-muted"
                aria-label={`Ver o caixa nº ${c.numero}`}
                onClick={() => setAberto(c)}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium">
                    Caixa nº <span className="num">{c.numero}</span> · {c.operador}
                  </span>
                  <span className="num text-xs text-muted-foreground">
                    {c.fechado_em ? formatDataHora(c.fechado_em) : "—"} · vendeu {formatBRL(c.resumo?.total_vendido ?? 0)}
                  </span>
                </span>
                <Diferenca valor={c.diferenca_centavos} />
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
        <div className="relative overflow-x-auto @max-2xl:hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Nº</TableHead>
                <TableHead>Operador</TableHead>
                <TableHead>Fechado em</TableHead>
                <TableHead className="text-right">Vendido</TableHead>
                <TableHead className="text-right">Esperado</TableHead>
                <TableHead className="text-right">Contado</TableHead>
                <TableHead className="text-right">Diferença</TableHead>
                <TableHead className="w-10 pr-3">
                  <span className="sr-only">Detalhe</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fechamentos.map((c) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => setAberto(c)}>
                  <TableCell className="num pl-5 font-medium">
                    {/* O botão dá acesso pelo teclado; o clique na linha inteira também abre. */}
                    <button
                      type="button"
                      className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                      aria-label={`Ver o caixa nº ${c.numero}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAberto(c);
                      }}
                    >
                      {c.numero}
                    </button>
                  </TableCell>
                  <TableCell>{c.operador}</TableCell>
                  <TableCell className="num text-muted-foreground">{c.fechado_em ? formatDataHora(c.fechado_em) : "—"}</TableCell>
                  <TableCell className="num text-right">{formatBRL(c.resumo?.total_vendido ?? 0)}</TableCell>
                  <TableCell className="num text-right">{formatBRL(c.esperado_centavos)}</TableCell>
                  <TableCell className="num text-right">{formatBRL(c.contado_centavos)}</TableCell>
                  <TableCell className="text-right">
                    <Diferenca valor={c.diferenca_centavos} />
                  </TableCell>
                  <TableCell className="pr-3">
                    <ChevronRightIcon className="size-4 text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={aberto !== null} onOpenChange={(o) => !o && setAberto(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          {aberto && <DetalheFechamento c={aberto} rotuloFuncionario={rotuloFuncionario} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function DetalheFechamento({ c, rotuloFuncionario }: { c: Fechamento; rotuloFuncionario: string }) {
  const mesmoDia = c.fechado_em && formatData(c.aberto_em) === formatData(c.fechado_em);
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Caixa nº {c.numero}</DialogTitle>
        <DialogDescription>
          {c.operador} · aberto {formatDataHora(c.aberto_em)}
          {c.fechado_em && <> · fechado {mesmoDia ? `às ${formatHora(c.fechado_em)}` : formatDataHora(c.fechado_em)}</>}
        </DialogDescription>
      </DialogHeader>

      {c.resumo && <ResultadoFechamento resumo={c.resumo} rotuloFuncionario={rotuloFuncionario} />}

      <section className="flex flex-col gap-2 text-sm">
        <h3 className="font-medium">Movimentos do caixa</h3>
        {c.movimentos.length ? (
          <ul className="flex flex-col divide-y rounded-lg border px-3">
            {c.movimentos.map((m) => (
              <li key={m.id} className="flex justify-between gap-3 py-2">
                <span className="min-w-0 truncate">
                  {MOVIMENTO_NOME[m.tipo]} · <span className="num">{formatHora(m.created_at)}</span>
                  {m.motivo && <span className="text-muted-foreground"> · {m.motivo}</span>}
                </span>
                <Money value={valorMovimento(m.tipo, m.valor_centavos)} flow className="font-medium" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Nenhum movimento neste caixa.</p>
        )}
      </section>

      {c.observacao && (
        <section className="flex flex-col gap-1 text-sm">
          <h3 className="font-medium">Observação</h3>
          <p className="text-muted-foreground">{c.observacao}</p>
        </section>
      )}
    </div>
  );
}
