"use client";

import { useEffect, useState } from "react";
import { Loader2Icon, NotebookPenIcon, PlusIcon, TriangleAlertIcon, WifiOffIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PaymentMethods } from "@/components/pdv/payment-methods";
import { CurrencyInput } from "@/components/shared/currency-input";
import { FormAlert } from "@/components/shared/form";
import { Kbd } from "@/components/shared/kbd";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME, type FormaPagamento } from "@/lib/pagamentos";
import { creditoCliente } from "../actions";
import { situacaoPagamentos, type Pagamento } from "../carrinho";
import type { CreditoCliente } from "../tipos";

export function PagamentoDialog({
  aberto,
  total,
  cliente,
  gerente,
  enviando,
  erro,
  falhaRede,
  onConfirmar,
  onClose,
}: {
  aberto: boolean;
  total: number;
  /** cliente da venda (a prazo exige um) */
  cliente: { id: string; nome: string } | null;
  /** gerente/dono passa do limite de crédito com aviso; operador não */
  gerente: boolean;
  enviando: boolean;
  erro: string | null;
  falhaRede: boolean;
  onConfirmar: (pagamentos: Pagamento[]) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && !enviando && onClose()}>
      <DialogContent className="sm:max-w-lg" onInteractOutside={(e) => enviando && e.preventDefault()}>
        {aberto && (
          <Formulario
            total={total}
            cliente={cliente}
            gerente={gerente}
            enviando={enviando}
            erro={erro}
            falhaRede={falhaRede}
            onConfirmar={onConfirmar}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({
  total,
  cliente,
  gerente,
  enviando,
  erro,
  falhaRede,
  onConfirmar,
  onClose,
}: Omit<Parameters<typeof PagamentoDialog>[0], "aberto">) {
  const [lista, setLista] = useState<Pagamento[]>([]);
  const [forma, setForma] = useState<FormaPagamento | null>(null);
  const [valor, setValor] = useState(total);
  const [recebido, setRecebido] = useState(0);

  const jaPago = lista.reduce((s, p) => s + p.valor, 0);
  const falta = total - jaPago;
  const atual: Pagamento | null = forma ? { forma, valor, ...(forma === "dinheiro" ? { recebido: recebido || valor } : {}) } : null;
  const todos = atual ? [...lista, atual] : lista;
  const s = situacaoPagamentos(total, todos);
  const podeDividir = !!atual && valor > 0 && valor < falta;
  const temCliente = !!cliente;

  // Crédito do cliente (saldo e limite atualizados, para avisar antes de vender a prazo).
  const [credito, setCredito] = useState<CreditoCliente | null>(null);
  useEffect(() => {
    if (!cliente) return;
    let vivo = true;
    creditoCliente(cliente.id).then((c) => vivo && setCredito(c));
    return () => {
      vivo = false;
    };
  }, [cliente]);
  const aPrazo = todos.filter((p) => p.forma === "prazo").reduce((soma, p) => soma + p.valor, 0);
  const novoSaldo = credito ? credito.saldo + aPrazo : 0;
  const acimaDoLimite = aPrazo > 0 && credito?.limite != null && novoSaldo > credito.limite;
  const bloqueadoPeloLimite = acimaDoLimite && !gerente;

  const podeFinalizar = s.fecha && !enviando && (total === 0 || todos.length > 0) && !bloqueadoPeloLimite;

  function escolher(f: FormaPagamento) {
    setForma(f);
    setValor(falta);
    setRecebido(0);
  }

  function dividir() {
    if (!atual || !podeDividir) return;
    setLista([...lista, { ...atual, recebido: atual.forma === "dinheiro" ? atual.valor : undefined }]);
    setForma(null);
    setValor(falta - atual.valor);
    setRecebido(0);
  }

  function finalizar() {
    if (podeFinalizar) onConfirmar(todos);
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        finalizar();
      }}
      onKeyDown={(e) => {
        if (e.key === "F4") {
          e.preventDefault();
          e.stopPropagation();
          finalizar();
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>Pagamento</DialogTitle>
        <DialogDescription>Escolha a forma. Para dividir (ex.: parte no Pix, parte em dinheiro), use “Dividir”.</DialogDescription>
      </DialogHeader>

      <div className="flex items-end justify-between gap-4 rounded-xl bg-muted px-4 py-3">
        <div className="flex flex-col">
          <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Total</span>
          <span className="num text-4xl leading-none font-semibold tracking-tight">{formatBRL(total)}</span>
        </div>
        <div className="flex flex-col items-end text-sm">
          {s.troco > 0 ? (
            <>
              <span className="text-xs text-muted-foreground">Troco</span>
              <span className="num text-2xl font-semibold">{formatBRL(s.troco)}</span>
            </>
          ) : s.falta > 0 ? (
            <>
              <span className="text-xs text-muted-foreground">Falta</span>
              <span className="num text-2xl font-semibold">{formatBRL(s.falta)}</span>
            </>
          ) : null}
        </div>
      </div>

      {lista.length > 0 && (
        <ul className="flex flex-col gap-1.5 text-sm">
          {lista.map((p, i) => (
            <li key={i} className="flex items-center justify-between rounded-lg border px-3 py-2">
              <span>{FORMA_NOME[p.forma]}</span>
              <span className="flex items-center gap-2">
                <span className="num font-medium">{formatBRL(p.valor)}</span>
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Remover pagamento" onClick={() => setLista(lista.filter((_, j) => j !== i))}>
                  <XIcon />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {falta > 0 && (
        <>
          <PaymentMethods value={forma} onChange={escolher} disabled={temCliente ? [] : ["prazo"]} />
          {!temCliente && <p className="-mt-3 text-xs text-muted-foreground">A prazo exige um cliente na venda.</p>}
        </>
      )}

      {atual && (
        <div className="grid animate-fade-up gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pag-valor" className="text-sm font-medium">Valor em {FORMA_NOME[atual.forma].toLowerCase()}</label>
            <CurrencyInput id="pag-valor" value={valor} onChange={(v) => setValor(Math.min(v, falta))} className="h-12 text-lg" autoFocus={atual.forma !== "dinheiro"} />
          </div>
          {atual.forma === "dinheiro" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pag-recebido" className="text-sm font-medium">Valor recebido</label>
              <CurrencyInput id="pag-recebido" value={recebido} onChange={setRecebido} className="h-12 text-lg" autoFocus aria-describedby="pag-recebido-dica" />
              <span id="pag-recebido-dica" className="text-xs text-muted-foreground">Deixe zerado se o cliente pagou o valor exato.</span>
            </div>
          )}
        </div>
      )}

      {s.recebidoInsuficiente && <p className="text-sm text-negative">Valor recebido menor que o valor em dinheiro.</p>}

      {cliente && aPrazo > 0 && credito && (
        <div
          role={acimaDoLimite ? "alert" : "status"}
          className={
            bloqueadoPeloLimite
              ? "flex items-start gap-3 rounded-xl bg-negative-soft px-4 py-3 text-sm"
              : acimaDoLimite
                ? "flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm"
                : "flex items-start gap-3 rounded-xl bg-muted px-4 py-3 text-sm"
          }
        >
          {acimaDoLimite ? (
            <TriangleAlertIcon className={bloqueadoPeloLimite ? "mt-0.5 size-4 shrink-0 text-negative" : "mt-0.5 size-4 shrink-0 text-warning"} />
          ) : (
            <NotebookPenIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          )}
          <div className="flex flex-col gap-0.5">
            {acimaDoLimite ? (
              <p className="font-medium">
                {credito.limite === 0
                  ? `${cliente.nome} não tem crédito liberado para comprar a prazo.`
                  : `Passa do limite de crédito de ${cliente.nome}.`}
              </p>
            ) : null}
            <p className={acimaDoLimite ? "text-muted-foreground" : undefined}>
              {credito.saldo > 0 ? <>Já deve <strong className="num">{formatBRL(credito.saldo)}</strong>. </> : "Não deve nada. "}
              Com esta compra: <strong className="num">{formatBRL(novoSaldo)}</strong>
              {credito.limite != null ? <> (limite <span className="num">{formatBRL(credito.limite)}</span>).</> : " (sem limite)."}
            </p>
            {acimaDoLimite && (
              <p className="text-muted-foreground">
                {bloqueadoPeloLimite ? "Peça a um gerente para finalizar, ou receba de outra forma." : "Como gerente, você pode finalizar mesmo assim."}
              </p>
            )}
          </div>
        </div>
      )}

      {falhaRede && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm">
          <WifiOffIcon className="mt-0.5 size-5 shrink-0 text-warning" />
          <div className="flex flex-col gap-1">
            <p className="font-medium">Sem conexão com o servidor.</p>
            <p className="text-muted-foreground">
              A venda <strong className="text-foreground">não foi perdida</strong>: os itens continuam no carrinho. Quando a internet voltar,
              toque em <strong className="text-foreground">Tentar de novo</strong>. Ela nunca será registrada em dobro.
            </p>
          </div>
        </div>
      )}
      <FormAlert>{erro}</FormAlert>

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={enviando}>Voltar</Button>
        {podeDividir && (
          <Button type="button" variant="secondary" onClick={dividir}>
            <PlusIcon /> Dividir
          </Button>
        )}
        <Button type="submit" size="lg" disabled={!podeFinalizar}>
          {enviando && <Loader2Icon className="animate-spin" />}
          {falhaRede ? "Tentar de novo" : "Finalizar venda"} <Kbd>F4</Kbd>
        </Button>
      </DialogFooter>
    </form>
  );
}
