"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { FormAlert } from "@/components/shared/form";
import { formatDataHora, nomeProprio } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { formatQuantidade, type Unidade } from "@/lib/quantity";
import { cn } from "@/lib/utils";
import { historicoEstoque, type ItemHistorico } from "../actions";
import type { ProdutoGestao } from "../queries";

const ROTULO: Record<ItemHistorico["tipo"], string> = {
  entrada: "Entrada",
  contagem: "Contagem",
  ajuste: "Ajuste",
  descarga: "Descarga",
  medicao: "Medição",
  venda: "Venda",
  cancelamento: "Cancelamento de venda",
  codigo_acrescentado: "Código acrescentado",
  codigo_removido: "Código removido",
};

export function HistoricoDialog({ produto, onClose }: { produto: ProdutoGestao | null; onClose: () => void }) {
  return (
    <Dialog open={produto !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {produto && <Conteudo key={produto.id} p={produto} />}
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({ p }: { p: ProdutoGestao }) {
  const [itens, setItens] = useState<ItemHistorico[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    historicoEstoque(p.id).then((r) => {
      if (!vivo) return;
      if (r.ok) setItens(r.dados);
      else setErro(r.erro);
    });
    return () => {
      vivo = false;
    };
  }, [p.id]);

  const unidade: Unidade = p.unidade;
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Histórico do produto</DialogTitle>
        <DialogDescription>
          {p.nome} · {p.estoqueContado ? `agora: ${formatQuantidade(p.estoque, unidade)}` : "estoque ainda não contado"}
        </DialogDescription>
      </DialogHeader>
      <FormAlert>{erro}</FormAlert>
      {!itens && !erro && (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-12 rounded-lg" />
          ))}
        </div>
      )}
      {itens && !itens.length && <p className="py-6 text-center text-sm text-muted-foreground">Nenhum movimento ainda.</p>}
      {itens && itens.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border">
          {itens.map((h, i) => {
            const q = h.quantidade === null ? null : Math.round(Number(h.quantidade) * 1000);
            const detalhe = [
              h.codigo,
              h.venda_numero !== null && `venda nº ${h.venda_numero}`,
              h.tanque,
              h.fornecedor,
              h.documento && `NF ${h.documento}`,
              h.custo_unitario !== null && `${formatBRL(Number(h.custo_unitario))} cada`,
              h.custo_medio !== null && h.tipo !== "venda" && `custo médio ${formatBRL(Number(h.custo_medio))}`,
              h.motivo,
              h.usuario &&
                (h.tipo === "codigo_removido" ? `removido por ${nomeProprio(h.usuario)}` : h.tipo === "cancelamento" ? `cancelada por ${nomeProprio(h.usuario)}` : nomeProprio(h.usuario)),
            ].filter(Boolean);
            return (
              <li key={i} className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">
                    {ROTULO[h.tipo]} <span className="num font-normal text-muted-foreground">· {formatDataHora(h.em)}</span>
                  </span>
                  <span className="text-xs text-pretty text-muted-foreground">{detalhe.join(" · ")}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end">
                  {q !== null && (
                    <span className={cn("num font-medium", q < 0 && "text-negative")}>
                      {q > 0 ? "+" : ""}
                      {formatQuantidade(q, unidade)}
                    </span>
                  )}
                  {h.saldo !== null && <span className="num text-xs text-muted-foreground">saldo {formatQuantidade(Math.round(Number(h.saldo) * 1000), unidade)}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
