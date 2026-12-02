"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/shared/currency-input";
import { Field, FormAlert } from "@/components/shared/form";
import { QuantityInput } from "@/components/shared/quantity-input";
import { formatBRL } from "@/lib/money";
import { formatQuantidade, MIL } from "@/lib/quantity";
import { cn } from "@/lib/utils";
import { movimentarEstoque } from "../actions";
import type { ProdutoGestao } from "../queries";

export type TipoMovimento = "entrada" | "contagem" | "ajuste";

const TITULO: Record<TipoMovimento, string> = { entrada: "Entrada de mercadoria", contagem: "Contagem", ajuste: "Ajuste de estoque" };
const MOTIVOS = ["Perda", "Quebra", "Vencido", "Consumo interno", "Devolução ao fornecedor"];

export function EstoqueDialog({
  alvo,
  onClose,
}: {
  alvo: { tipo: TipoMovimento; produto: ProdutoGestao } | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={alvo !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        {alvo && <Conteudo key={alvo.produto.id + alvo.tipo} tipoInicial={alvo.tipo} p={alvo.produto} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({ tipoInicial, p, onClose }: { tipoInicial: TipoMovimento; p: ProdutoGestao; onClose: () => void }) {
  const [tipo, setTipo] = useState(tipoInicial);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();

  // Entrada
  const [emCaixas, setEmCaixas] = useState(false);
  const [quantidade, setQuantidade] = useState(0);
  const [valorPago, setValorPago] = useState(0);
  const [fornecedor, setFornecedor] = useState("");
  const [documento, setDocumento] = useState("");
  // Contagem
  const [contado, setContado] = useState(0);
  // Ajuste
  const [tirar, setTirar] = useState(true);
  const [motivo, setMotivo] = useState("");

  const porCaixa = tipo === "entrada" && emCaixas && !!p.unidadesCaixa;
  const qtdBase = porCaixa ? quantidade * p.unidadesCaixa! : quantidade; // milésimos da unidade do produto
  const saldoBase = p.estoqueContado ? Math.max(p.estoque, 0) : 0;
  const custoAtual = p.custo ?? 0;
  const custoMedio = valorPago > 0 && qtdBase > 0 ? Math.round((saldoBase * custoAtual + valorPago * MIL) / (saldoBase + qtdBase)) : null;
  const custoUnitario = valorPago > 0 && qtdBase > 0 ? Math.round((valorPago * MIL) / qtdBase) : null;
  const unidadeTexto = p.unidade === "KG" ? "quilo" : "unidade";

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    startSalvar(async () => {
      const r =
        tipo === "entrada"
          ? await movimentarEstoque({ tipo, produtoId: p.id, quantidade: qtdBase, custoTotal: valorPago > 0 ? valorPago : null, fornecedor, documento })
          : tipo === "contagem"
            ? await movimentarEstoque({ tipo, produtoId: p.id, quantidade: contado })
            : await movimentarEstoque({ tipo, produtoId: p.id, quantidade: tirar ? -quantidade : quantidade, motivo });
      if (!r.ok) return setErro(r.erro);
      toast.success(r.mensagem);
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{TITULO[tipo]}</DialogTitle>
        <DialogDescription>
          {p.nome} · estoque{" "}
          {p.estoqueContado ? <span className="num font-medium text-foreground">{formatQuantidade(p.estoque, p.unidade)}</span> : "ainda não contado"}
        </DialogDescription>
      </DialogHeader>

      <div role="tablist" aria-label="Tipo de movimento" className="grid grid-cols-3 rounded-lg border bg-muted/60 p-0.5 text-sm font-medium">
        {(Object.keys(TITULO) as TipoMovimento[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tipo === t}
            onClick={() => {
              setTipo(t);
              setQuantidade(0);
              setErro(null);
            }}
            className={cn("h-8 rounded-md text-muted-foreground pointer-coarse:h-10", tipo === t && "bg-card text-foreground shadow-card")}
          >
            {t === "entrada" ? "Entrada" : t === "contagem" ? "Contagem" : "Ajuste"}
          </button>
        ))}
      </div>
      <FormAlert>{erro}</FormAlert>

      {tipo === "entrada" && (
        <>
          {!p.estoqueContado && (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              Este produto ainda não foi contado: o estoque passa a ser a quantidade desta entrada. Se já havia unidades na prateleira, faça uma contagem depois.
            </p>
          )}
          {p.unidadesCaixa && (
            <div role="radiogroup" aria-label="Chegou em" className="flex h-9 rounded-lg border bg-muted/60 p-0.5 text-sm font-medium">
              {[false, true].map((cx) => (
                <button
                  key={String(cx)}
                  type="button"
                  role="radio"
                  aria-checked={emCaixas === cx}
                  onClick={() => setEmCaixas(cx)}
                  className={cn("flex-1 rounded-md text-muted-foreground", emCaixas === cx && "bg-card text-foreground shadow-card")}
                >
                  {cx ? `Caixas (${p.unidadesCaixa} un)` : "Unidades"}
                </button>
              ))}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="mov-qtd" label={porCaixa ? "Caixas que chegaram" : "Quantidade que chegou"} dica={porCaixa && quantidade > 0 ? `= ${formatQuantidade(qtdBase, "UN")}` : undefined}>
              <QuantityInput key={String(porCaixa)} id="mov-qtd" unidade={porCaixa ? "UN" : p.unidade} value={quantidade} onChange={setQuantidade} autoFocus />
            </Field>
            {p.custo !== null && (
              <Field id="mov-valor" label="Valor pago (total)" opcional dica={custoUnitario !== null ? `${formatBRL(custoUnitario)} por ${unidadeTexto}` : "Da nota, para este produto."}>
                <CurrencyInput id="mov-valor" value={valorPago} onChange={setValorPago} />
              </Field>
            )}
          </div>
          {custoMedio !== null && (
            <p className="flex justify-between rounded-lg bg-muted px-3 py-2 text-sm">
              <span className="text-muted-foreground">Custo médio: {formatBRL(custoAtual)} →</span>
              <span className="num font-medium">{formatBRL(custoMedio)} por {unidadeTexto}</span>
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="mov-fornecedor" label="Fornecedor" opcional>
              <Input id="mov-fornecedor" value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} maxLength={120} />
            </Field>
            <Field id="mov-documento" label="Nota fiscal" opcional>
              <Input id="mov-documento" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={60} placeholder="Ex.: 12345" />
            </Field>
          </div>
        </>
      )}

      {tipo === "contagem" && (
        <>
          <Field id="mov-contado" label="Quantidade contada" dica="Conte o que está na loja e no depósito agora.">
            <QuantityInput id="mov-contado" unidade={p.unidade} value={contado} onChange={setContado} autoFocus />
          </Field>
          {p.estoqueContado && (
            <p className="flex justify-between rounded-lg bg-muted px-3 py-2 text-sm">
              <span className="text-muted-foreground">Sistema: {formatQuantidade(p.estoque, p.unidade)} · diferença</span>
              <span className={cn("num font-medium", contado - p.estoque < 0 && "text-negative")}>
                {contado - p.estoque > 0 ? "+" : ""}
                {formatQuantidade(contado - p.estoque, p.unidade)}
              </span>
            </p>
          )}
        </>
      )}

      {tipo === "ajuste" && (
        <>
          <div role="radiogroup" aria-label="Direção do ajuste" className="flex h-9 rounded-lg border bg-muted/60 p-0.5 text-sm font-medium">
            {[true, false].map((t) => (
              <button
                key={String(t)}
                type="button"
                role="radio"
                aria-checked={tirar === t}
                onClick={() => setTirar(t)}
                className={cn("flex-1 rounded-md text-muted-foreground", tirar === t && "bg-card text-foreground shadow-card")}
              >
                {t ? "Tirar do estoque" : "Pôr no estoque"}
              </button>
            ))}
          </div>
          <Field id="mov-ajuste" label="Quantidade">
            <QuantityInput id="mov-ajuste" unidade={p.unidade} value={quantidade} onChange={setQuantidade} autoFocus />
          </Field>
          <Field id="mov-motivo" label="Motivo">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                {MOTIVOS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={motivo === m}
                    onClick={() => setMotivo(m)}
                    className={cn("h-8 rounded-full border px-3 text-xs font-medium text-muted-foreground pointer-coarse:h-10", motivo === m && "border-foreground/40 bg-muted text-foreground")}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <Input id="mov-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ou escreva o motivo" />
            </div>
          </Field>
        </>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Voltar</Button>
        <Button type="submit" disabled={salvando}>
          {tipo === "entrada" ? "Registrar entrada" : tipo === "contagem" ? "Registrar contagem" : "Registrar ajuste"}
        </Button>
      </DialogFooter>
    </form>
  );
}
