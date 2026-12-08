"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CopyIcon, HandCoinsIcon, Loader2Icon, LockOpenIcon, PrinterIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PaymentMethods } from "@/components/pdv/payment-methods";
import { CurrencyInput } from "@/components/shared/currency-input";
import { FormAlert } from "@/components/shared/form";
import { novoUuid } from "@/lib/uuid";
import { comprovanteTexto, type ComprovanteRecebimento } from "@/features/venda/cupom";
import { COLUNAS, imprimirCupom, useConfigImpressora } from "@/features/venda/impressora";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME, type FormaPagamento } from "@/lib/pagamentos";
import { receberCliente } from "../actions";

type Props = {
  cliente: { id: string; nome: string };
  saldo: number;
  /** meu caixa aberto: o recebimento entra nele */
  meuCaixa: { numero: number } | null;
};

/** "Receber": pagamento total ou parcial do fiado, no caixa aberto de quem recebe. */
export function Receber(props: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button onClick={() => setAberto(true)} disabled={props.saldo <= 0}>
        <HandCoinsIcon /> Receber
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-lg">{aberto && <Formulario {...props} onClose={() => setAberto(false)} />}</DialogContent>
      </Dialog>
    </>
  );
}

function Formulario({ cliente, saldo, meuCaixa, onClose }: Props & { onClose: () => void }) {
  // Uma chave por recebimento: se a internet cair e tentar de novo, não lança em dobro.
  const [chave] = useState(() => novoUuid());
  const [forma, setForma] = useState<Exclude<FormaPagamento, "prazo"> | null>(null);
  const [valor, setValor] = useState(saldo);
  const [recebido, setRecebido] = useState(0);
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [comprovante, setComprovante] = useState<ComprovanteRecebimento | null>(null);
  const [enviando, startEnviar] = useTransition();

  if (comprovante) return <Comprovante c={comprovante} onClose={onClose} />;

  if (!meuCaixa) {
    return (
      <div className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Receber de {cliente.nome}</DialogTitle>
          <DialogDescription>O pagamento entra no seu caixa aberto.</DialogDescription>
        </DialogHeader>
        <p className="rounded-xl bg-muted px-3 py-2.5 text-sm">Você não tem caixa aberto. Abra o seu caixa para receber.</p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button asChild>
            <Link href="/caixa">
              <LockOpenIcon /> Abrir caixa
            </Link>
          </Button>
        </DialogFooter>
      </div>
    );
  }

  const troco = forma === "dinheiro" && recebido > valor ? recebido - valor : 0;
  const recebidoMenor = forma === "dinheiro" && recebido > 0 && recebido < valor;
  const pode = !!forma && valor > 0 && valor <= saldo && !recebidoMenor && !enviando;

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!pode || !forma) return;
    setErro(null);
    startEnviar(async () => {
      const r = await receberCliente({ clienteId: cliente.id, chave, forma, valor, recebido: forma === "dinheiro" ? recebido || valor : undefined, observacao });
      if (!r.ok) return setErro(r.erro);
      setComprovante(r.comprovante);
    });
  }

  return (
    <form onSubmit={confirmar} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Receber de {cliente.nome}</DialogTitle>
        <DialogDescription>Entra no seu caixa nº {meuCaixa.numero}. Pode ser o total ou só uma parte.</DialogDescription>
      </DialogHeader>

      <div className="flex items-end justify-between gap-4 rounded-xl bg-muted px-4 py-3">
        <div className="flex flex-col">
          <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Em aberto</span>
          <span className="num text-3xl leading-none font-semibold tracking-tight">{formatBRL(saldo)}</span>
        </div>
        {valor > 0 && valor < saldo && (
          <div className="flex flex-col items-end text-sm">
            <span className="text-xs text-muted-foreground">Fica devendo</span>
            <span className="num text-xl font-semibold">{formatBRL(saldo - valor)}</span>
          </div>
        )}
      </div>

      <PaymentMethods value={forma} onChange={(f) => setForma(f as Exclude<FormaPagamento, "prazo">)} ocultar={["prazo"]} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="rec-valor" className="text-sm font-medium">
            Valor pago
          </label>
          <CurrencyInput id="rec-valor" value={valor} onChange={(v) => setValor(Math.min(v, saldo))} className="h-12 text-lg" />
          {valor < saldo && (
            <button type="button" onClick={() => setValor(saldo)} className="w-fit text-xs text-muted-foreground underline underline-offset-4">
              Receber tudo ({formatBRL(saldo)})
            </button>
          )}
        </div>
        {forma === "dinheiro" && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rec-recebido" className="text-sm font-medium">
              Valor recebido
            </label>
            <CurrencyInput id="rec-recebido" value={recebido} onChange={setRecebido} className="h-12 text-lg" autoFocus aria-describedby="rec-recebido-dica" />
            <span id="rec-recebido-dica" className="text-xs text-muted-foreground">
              {troco > 0 ? (
                <>
                  Troco: <strong className="num text-foreground">{formatBRL(troco)}</strong>
                </>
              ) : (
                "Deixe zerado se pagou o valor exato."
              )}
            </span>
          </div>
        )}
      </div>
      {recebidoMenor && <p className="text-sm text-negative">Valor recebido menor que o valor pago.</p>}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="rec-obs" className="text-sm font-medium">
          Observação <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
        </label>
        <Input id="rec-obs" value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={200} autoComplete="off" />
      </div>

      <FormAlert>{erro}</FormAlert>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={enviando}>
          Voltar
        </Button>
        <Button type="submit" disabled={!pode}>
          {enviando && <Loader2Icon className="animate-spin" />}
          Confirmar {forma ? `${formatBRL(valor)} em ${FORMA_NOME[forma].toLowerCase()}` : "recebimento"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Comprovante({ c, onClose }: { c: ComprovanteRecebimento; onClose: () => void }) {
  const impressora = useConfigImpressora();
  const texto = comprovanteTexto(c, COLUNAS[impressora.largura]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Comprovante copiado", { description: "Cole no WhatsApp do cliente." });
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Recebido {formatBRL(c.valor)}</DialogTitle>
        <DialogDescription>
          {c.troco > 0 && `Troco de ${formatBRL(c.troco)}. `}
          {c.saldo > 0 ? `${c.cliente} ainda deve ${formatBRL(c.saldo)}.` : "Conta quitada."}
        </DialogDescription>
      </DialogHeader>
      <pre
        className="cupom-papel max-h-80 overflow-auto rounded-lg border bg-card p-3 font-mono text-[11px] leading-snug whitespace-pre select-all"
        aria-label="Comprovante de pagamento"
      >
        {texto}
      </pre>
      <DialogFooter className="gap-2">
        <Button variant="outline" onClick={copiar}>
          <CopyIcon /> Copiar
        </Button>
        <Button variant="outline" onClick={() => imprimirCupom(impressora.largura)}>
          <PrinterIcon /> Imprimir
        </Button>
        <Button onClick={onClose}>Concluir</Button>
      </DialogFooter>
    </div>
  );
}
