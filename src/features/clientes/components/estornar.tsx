"use client";

import { useState, useTransition } from "react";
import { Loader2Icon, Undo2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, FormAlert } from "@/components/shared/form";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME, type FormaPagamento } from "@/lib/pagamentos";
import { cn } from "@/lib/utils";
import { estornarRecebimento } from "../actions";

const MOTIVOS = ["Lançado no cliente errado", "Valor digitado errado", "Forma de pagamento errada", "Pagamento não caiu"];

/** Estornar um recebimento lançado errado (só com o caixa dele ainda aberto). */
export function Estornar({ recebimento }: { recebimento: { id: string; numero: number; valor: number; forma: FormaPagamento; caixaNumero: number } }) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    startSalvar(async () => {
      const r = await estornarRecebimento({ recebimentoId: recebimento.id, motivo });
      if (!r.ok) return setErro(r.erro);
      toast.success(r.mensagem, { description: r.lembrete, duration: 10_000 });
      setAberto(false);
    });
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setAberto(true)} aria-label={`Estornar recebimento nº ${recebimento.numero}`}>
        <Undo2Icon /> Estornar
      </Button>
      <Dialog
        open={aberto}
        onOpenChange={(o) => {
          setAberto(o);
          if (!o) setMotivo("");
        }}
      >
        <DialogContent className="sm:max-w-md">
          <form onSubmit={confirmar} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Estornar o recebimento nº {recebimento.numero}</DialogTitle>
              <DialogDescription>
                {formatBRL(recebimento.valor)} em {FORMA_NOME[recebimento.forma].toLowerCase()} voltam para a conta do cliente e saem do caixa nº{" "}
                {recebimento.caixaNumero}. Fica registrado quem estornou e o motivo.
              </DialogDescription>
            </DialogHeader>
            <FormAlert>{erro}</FormAlert>
            <Field id="motivo-estorno" label="Motivo">
              <div className="flex flex-wrap gap-1.5">
                {MOTIVOS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMotivo(m)}
                    aria-pressed={motivo === m}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs text-muted-foreground hover:bg-muted pointer-coarse:py-2",
                      motivo === m && "border-foreground/40 bg-muted text-foreground",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <Input id="motivo-estorno" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ou escreva o motivo" maxLength={300} autoComplete="off" />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAberto(false)}>
                Voltar
              </Button>
              <Button type="submit" variant="destructive" disabled={salvando || motivo.trim().length < 3}>
                {salvando && <Loader2Icon className="animate-spin" />}
                Estornar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
