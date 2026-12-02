"use client";

import { useState, useTransition } from "react";
import { DropletsIcon, RulerIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/shared/currency-input";
import { Field, FormAlert } from "@/components/shared/form";
import { QuantityInput } from "@/components/shared/quantity-input";
import { formatInteiro } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { formatQuantidade, MIL } from "@/lib/quantity";
import { cn } from "@/lib/utils";
import { movimentarTanque } from "../actions";
import type { TanqueGestao } from "../queries";

/** Posto: nível de cada tanque, descarga e medição pela régua. */
export function Tanques({ tanques, podeEditar }: { tanques: TanqueGestao[]; podeEditar: boolean }) {
  const [alvo, setAlvo] = useState<{ tipo: "descarga" | "medicao"; tanque: TanqueGestao } | null>(null);
  if (!tanques.length) return null;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="titulo-tanques">
      <h2 id="titulo-tanques" className="text-lg font-semibold tracking-tight">Tanques</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tanques.map((t) => {
          const nivel = t.capacidade > 0 ? Math.max(0, t.estoque) / t.capacidade : 0;
          const baixo = t.medido && nivel < 0.15;
          return (
            <div key={t.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card">
              <div className="flex flex-col">
                <span className="font-medium">{t.produto}</span>
                <span className="text-xs text-muted-foreground">
                  {t.nome} · {t.bicos.length === 1 ? "bico" : "bicos"} {t.bicos.join(", ")}
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="h-2 overflow-hidden rounded-full bg-muted">
                  <span className={cn("block h-full rounded-full bg-foreground/25", baixo && "bg-warning")} style={{ width: t.medido ? `${Math.round(nivel * 100)}%` : 0 }} />
                </span>
                <span className={cn("num text-sm", baixo && "font-medium text-warning", !t.medido && "text-muted-foreground")}>
                  {t.medido ? (
                    <>
                      {baixo && "Tanque baixo · "}
                      {formatInteiro(Math.floor(t.estoque / 1000))} L <span className="text-muted-foreground">de {formatInteiro(Math.round(t.capacidade / 1000))} L</span>
                    </>
                  ) : (
                    "Ainda não medido"
                  )}
                </span>
              </div>
              {podeEditar && (
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" variant="outline" onClick={() => setAlvo({ tipo: "descarga", tanque: t })}>
                    <DropletsIcon /> Descarga
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setAlvo({ tipo: "medicao", tanque: t })}>
                    <RulerIcon /> Medição
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Dialog open={alvo !== null} onOpenChange={(o) => !o && setAlvo(null)}>
        <DialogContent className="sm:max-w-md">
          {alvo && <TanqueForm key={alvo.tanque.id + alvo.tipo} tipo={alvo.tipo} t={alvo.tanque} onClose={() => setAlvo(null)} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function TanqueForm({ tipo, t, onClose }: { tipo: "descarga" | "medicao"; t: TanqueGestao; onClose: () => void }) {
  const [litros, setLitros] = useState(0);
  const [valorPago, setValorPago] = useState(0);
  const [fornecedor, setFornecedor] = useState("");
  const [documento, setDocumento] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();
  const livre = t.capacidade - (t.medido ? t.estoque : 0);
  const diferenca = litros - t.estoque;

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    startSalvar(async () => {
      const r =
        tipo === "descarga"
          ? await movimentarTanque({ tipo, tanqueId: t.id, litros, custoTotal: valorPago > 0 ? valorPago : null, fornecedor, documento })
          : await movimentarTanque({ tipo, tanqueId: t.id, litros });
      if (!r.ok) return setErro(r.erro);
      const dif = r.dados.diferenca;
      toast.success(r.mensagem, dif !== undefined && dif !== 0 ? { description: `Diferença: ${dif > 0 ? "+" : ""}${formatQuantidade(dif, "L")}` } : undefined);
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{tipo === "descarga" ? "Descarga de combustível" : "Medição pela régua"}</DialogTitle>
        <DialogDescription>
          {t.produto} · {t.nome} · {t.medido ? `sistema: ${formatQuantidade(t.estoque, "L")}` : "ainda não medido"}
        </DialogDescription>
      </DialogHeader>
      <FormAlert>{erro}</FormAlert>
      <Field
        id="tanque-litros"
        label={tipo === "descarga" ? "Litros descarregados" : "Litros medidos"}
        dica={tipo === "descarga" ? `Cabem até ${formatQuantidade(Math.max(0, livre), "L")}.` : undefined}
      >
        <QuantityInput id="tanque-litros" unidade="L" value={litros} onChange={setLitros} autoFocus />
      </Field>
      {tipo === "descarga" ? (
        <>
          <Field
            id="tanque-valor"
            label="Valor pago (total)"
            opcional
            dica={valorPago > 0 && litros > 0 ? `${formatBRL(Math.round((valorPago * MIL) / litros))} por litro` : "Da nota fiscal."}
          >
            <CurrencyInput id="tanque-valor" value={valorPago} onChange={setValorPago} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="tanque-fornecedor" label="Distribuidora" opcional>
              <Input id="tanque-fornecedor" value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} maxLength={120} />
            </Field>
            <Field id="tanque-nf" label="Nota fiscal" opcional>
              <Input id="tanque-nf" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={60} />
            </Field>
          </div>
        </>
      ) : (
        t.medido &&
        litros > 0 && (
          <p className="flex justify-between rounded-lg bg-muted px-3 py-2 text-sm">
            <span className="text-muted-foreground">Diferença para o sistema</span>
            <span className={cn("num font-medium", diferenca < 0 && "text-negative")}>
              {diferenca > 0 ? "+" : ""}
              {formatQuantidade(diferenca, "L")}
            </span>
          </p>
        )
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Voltar</Button>
        <Button type="submit" disabled={salvando}>{tipo === "descarga" ? "Registrar descarga" : "Registrar medição"}</Button>
      </DialogFooter>
    </form>
  );
}
