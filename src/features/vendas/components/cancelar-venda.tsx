"use client";

import { useState, useTransition } from "react";
import { BanIcon, InfoIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, FormAlert } from "@/components/shared/form";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME } from "@/lib/pagamentos";
import { cn } from "@/lib/utils";
import { cancelarVenda } from "../actions";
import type { VendaDetalhe } from "../queries";

const MOTIVOS = ["Cliente desistiu", "Erro na digitação", "Venda em duplicidade", "Produto com defeito", "Troca de produto"];

/** Cancelar venda: motivo obrigatório e o que fazer com o dinheiro. */
export function CancelarVenda({ venda }: { venda: VendaDetalhe }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button variant="destructive" onClick={() => setAberto(true)}>
        <BanIcon /> Cancelar venda
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-lg">{aberto && <Formulario venda={venda} onClose={() => setAberto(false)} />}</DialogContent>
      </Dialog>
    </>
  );
}

function Formulario({ venda, onClose }: { venda: VendaDetalhe; onClose: () => void }) {
  const [motivo, setMotivo] = useState("");
  const caixaFechadoComDinheiro = !venda.caixa.aberto && venda.dinheiro > 0;
  const semDinheiroNoCaixa = !!venda.meuCaixa && venda.meuCaixa.dinheiro < venda.dinheiro;
  // devolver pelo meu caixa só se ele existe e tem o dinheiro
  const [devolver, setDevolver] = useState(caixaFechadoComDinheiro && !!venda.meuCaixa && !semDinheiroNoCaixa);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();
  const outras = venda.cupom.pagamentos.filter((p) => p.forma !== "dinheiro");

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    startSalvar(async () => {
      const r = await cancelarVenda({ vendaId: venda.id, motivo, devolverDinheiro: devolver });
      if (!r.ok) return setErro(r.erro);
      toast.success(r.mensagem, { description: r.lembretes.join(" "), duration: 10_000 });
      onClose();
    });
  }

  return (
    <form onSubmit={confirmar} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Cancelar a venda nº {venda.numero}</DialogTitle>
        <DialogDescription>
          Total de {formatBRL(venda.cupom.total)}. O estoque volta e a venda deixa de contar no caixa e no painel. Fica registrado quem cancelou, quando e o
          motivo.
        </DialogDescription>
      </DialogHeader>
      <FormAlert>{erro}</FormAlert>

      <Field id="motivo" label="Motivo">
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
        <Input id="motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ou escreva o motivo" maxLength={300} autoComplete="off" />
      </Field>

      {venda.dinheiro > 0 && venda.caixa.aberto && (
        <Nota>
          Devolva <strong>{formatBRL(venda.dinheiro)}</strong> em dinheiro pela gaveta do caixa nº {venda.caixa.numero}. O dinheiro esperado desse caixa já vai
          descontar.
        </Nota>
      )}

      {caixaFechadoComDinheiro && (
        <fieldset role="radiogroup" className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
          <legend className="px-1 font-medium">Devolução em dinheiro ({formatBRL(venda.dinheiro)})</legend>
          <p className="text-xs text-muted-foreground">O caixa nº {venda.caixa.numero} já foi fechado e o fechamento dele não muda.</p>
          <Opcao
            marcado={devolver}
            desabilitado={!venda.meuCaixa || semDinheiroNoCaixa}
            onClick={() => setDevolver(true)}
            titulo={venda.meuCaixa ? `Devolver pelo meu caixa nº ${venda.meuCaixa.numero}` : "Devolver pelo meu caixa"}
            texto={
              !venda.meuCaixa
                ? "Você não tem caixa aberto. Abra o seu caixa para devolver em dinheiro."
                : semDinheiroNoCaixa
                  ? `Seu caixa tem ${formatBRL(venda.meuCaixa.dinheiro)} em dinheiro. Faça um suprimento antes.`
                  : "Sai da sua gaveta como devolução e aparece no seu fechamento."
            }
          />
          <Opcao
            marcado={!devolver}
            onClick={() => setDevolver(false)}
            titulo="Não devolver em dinheiro"
            texto="Ex.: o cliente trocou por outro produto. Nenhum dinheiro sai da gaveta."
          />
        </fieldset>
      )}

      {outras.length > 0 && (
        <Nota>
          {outras.map((p) => (
            <span key={p.forma} className="block">
              {p.forma === "prazo"
                ? `${formatBRL(p.valor)} a prazo saem da conta do cliente.`
                : p.forma === "pix"
                  ? `Pix de ${formatBRL(p.valor)}: devolva pelo banco.`
                  : `${FORMA_NOME[p.forma]} de ${formatBRL(p.valor)}: estorne na maquininha.`}
            </span>
          ))}
        </Nota>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Voltar
        </Button>
        <Button type="submit" variant="destructive" disabled={salvando || motivo.trim().length < 3}>
          Cancelar venda
        </Button>
      </DialogFooter>
    </form>
  );
}

function Nota({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-xl bg-muted px-3 py-2.5 text-sm">
      <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div>{children}</div>
    </div>
  );
}

function Opcao({ marcado, desabilitado, onClick, titulo, texto }: { marcado: boolean; desabilitado?: boolean; onClick: () => void; titulo: string; texto: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={marcado}
      disabled={desabilitado}
      onClick={onClick}
      className={cn(
        "flex flex-col items-start gap-0.5 rounded-lg border p-3 text-left disabled:cursor-not-allowed disabled:opacity-60",
        marcado && "border-foreground/40 bg-muted",
      )}
    >
      <span className="font-medium">{titulo}</span>
      <span className="text-xs text-muted-foreground">{texto}</span>
    </button>
  );
}
