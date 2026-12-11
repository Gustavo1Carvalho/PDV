"use client";

import { useEffect, useState } from "react";
import { Loader2Icon, NotebookPenIcon, PlusIcon, TriangleAlertIcon, WifiOffIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FORMAS_PAGAMENTO, PaymentMethods } from "@/components/pdv/payment-methods";
import { CurrencyInput } from "@/components/shared/currency-input";
import { FormAlert } from "@/components/shared/form";
import { Kbd } from "@/components/shared/kbd";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";
import { FORMA_NOME, notasSugeridas, type FormaPagamento } from "@/lib/pagamentos";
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
  falha,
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
  /** rede: sem internet aqui; servidor: o sistema não respondeu. Nos dois, "Tentar de novo" não duplica. */
  falha: "rede" | "servidor" | null;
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
            falha={falha}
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
  falha,
  onConfirmar,
  onClose,
}: Omit<Parameters<typeof PagamentoDialog>[0], "aberto">) {
  const [lista, setLista] = useState<Pagamento[]>([]);
  const [forma, setForma] = useState<FormaPagamento | null>(null);
  const [valor, setValor] = useState(total);
  const [recebido, setRecebido] = useState(0);
  // O campo "Valor em …" só aparece quando a pessoa pede para dividir.
  const [dividindo, setDividindo] = useState(false);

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
    setDividindo(false);
  }

  /** Botão de nota: preenche o recebido e volta o cursor ao campo (Enter finaliza). */
  function receber(v: number) {
    setRecebido(v);
    requestAnimationFrame(() => document.getElementById("pag-recebido")?.focus());
  }

  const desligadas: FormaPagamento[] = temCliente ? [] : ["prazo"];
  /** Teclas 1 a 5 escolhem a forma (fora dos campos de valor, onde os números são digitados). */
  function teclaForma(tecla: string): boolean {
    const f = FORMAS_PAGAMENTO[Number(tecla) - 1]?.value;
    if (!f || falta <= 0 || desligadas.includes(f)) return false;
    escolher(f);
    // Dinheiro já leva o cursor ao "Valor recebido"; nas outras, o foco vai para a forma (Enter finaliza).
    if (f !== "dinheiro" && !dividindo) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-forma="${f}"]`)?.focus());
    return true;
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
        const alvo = e.target as HTMLElement;
        if (e.key === "F4") {
          e.preventDefault();
          e.stopPropagation();
          finalizar();
          return;
        }
        if (alvo.closest("input, textarea") || e.ctrlKey || e.altKey || e.metaKey) return;
        // Enter logo depois de tocar numa nota: finaliza (o valor já está preenchido).
        if (e.key === "Enter" && alvo.closest("[data-nota]")) {
          e.preventDefault();
          finalizar();
          return;
        }
        if (/^[1-5]$/.test(e.key) && teclaForma(e.key)) {
          e.preventDefault();
          return;
        }
        // Enter numa forma: escolhe; se ela já está escolhida, finaliza.
        const f = alvo.closest<HTMLElement>("[data-forma]")?.dataset.forma as FormaPagamento | undefined;
        if (e.key === "Enter" && f) {
          e.preventDefault();
          if (f !== forma) escolher(f);
          else finalizar();
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>Pagamento</DialogTitle>
        <DialogDescription>
          Escolha a forma<span className="pointer-coarse:hidden"> (teclas 1 a 5) e aperte Enter para finalizar</span>.
        </DialogDescription>
      </DialogHeader>

      <div className={cn("grid gap-2", s.troco > 0 && "grid-cols-2")}>
        <div className="flex items-end justify-between gap-4 rounded-xl bg-muted px-4 py-3">
          <div className="flex flex-col">
            <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Total</span>
            <span className={cn("num leading-none font-semibold tracking-tight", s.troco > 0 ? "text-3xl" : "text-4xl")}>{formatBRL(total)}</span>
          </div>
          {s.troco === 0 && s.falta > 0 && s.falta < total && (
            <div className="flex flex-col items-end text-sm">
              <span className="text-xs text-muted-foreground">Falta</span>
              <span className="num text-2xl font-semibold">{formatBRL(s.falta)}</span>
            </div>
          )}
        </div>
        {s.troco > 0 && (
          <div role="status" className="flex animate-fade-up flex-col justify-end rounded-xl bg-brand-soft px-4 py-3 text-brand-soft-foreground ring-1 ring-brand/30">
            <span className="text-xs font-medium tracking-wider uppercase">Troco</span>
            <span className="num text-4xl leading-none font-bold tracking-tight">{formatBRL(s.troco)}</span>
          </div>
        )}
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
          <PaymentMethods value={forma} onChange={escolher} disabled={desligadas} atalhos />
          {!temCliente && <p className="-mt-3 text-xs text-muted-foreground">A prazo exige um cliente na venda.</p>}
        </>
      )}

      {atual && (dividindo || atual.forma === "dinheiro") && (
        <div className={cn("grid animate-fade-up gap-3", dividindo && atual.forma === "dinheiro" && "sm:grid-cols-2")}>
          {dividindo && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pag-valor" className="text-sm font-medium">Valor em {FORMA_NOME[atual.forma].toLowerCase()}</label>
              <CurrencyInput id="pag-valor" value={valor} onChange={(v) => setValor(Math.min(v, falta))} className="h-12 text-lg" autoFocus aria-describedby="pag-valor-dica" />
              <span id="pag-valor-dica" className="text-xs text-muted-foreground">O resto você paga em outra forma depois.</span>
            </div>
          )}
          {atual.forma === "dinheiro" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pag-recebido" className="text-sm font-medium">Valor recebido</label>
              <CurrencyInput id="pag-recebido" value={recebido} onChange={setRecebido} className="h-12 text-lg" autoFocus={!dividindo} aria-describedby="pag-recebido-dica" />
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Notas recebidas">
                <Button type="button" variant="outline" size="sm" data-nota onClick={() => receber(valor)}>Exato</Button>
                {notasSugeridas(valor).map((n) => (
                  <Button key={n} type="button" variant="outline" size="sm" className="num" data-nota onClick={() => receber(n)}>
                    {formatBRL(n).replace(",00", "")}
                  </Button>
                ))}
              </div>
              <span id="pag-recebido-dica" className="text-xs text-muted-foreground">Deixe zerado se o cliente pagou o valor exato.</span>
            </div>
          )}
        </div>
      )}

      {atual && !dividindo && falta > 0 && total > 0 && (
        <button type="button" className="-mt-2 self-start text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => setDividindo(true)}>
          Dividir o pagamento (parte em {FORMA_NOME[atual.forma].toLowerCase()}, parte em outra forma)
        </button>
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

      {falha && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm">
          <WifiOffIcon className="mt-0.5 size-5 shrink-0 text-warning" />
          <div className="flex flex-col gap-1">
            <p className="font-medium">{falha === "rede" ? "Sem conexão com o servidor." : "O sistema não respondeu a tempo."}</p>
            <p className="text-muted-foreground">
              A venda <strong className="text-foreground">não foi perdida</strong>: os itens continuam no carrinho.{" "}
              {falha === "rede" ? "Quando a internet voltar, toque em " : "Toque em "}
              <strong className="text-foreground">Tentar de novo</strong>. Ela nunca será registrada em dobro.
            </p>
          </div>
        </div>
      )}
      <FormAlert>{erro}</FormAlert>

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={enviando}>Voltar</Button>
        {dividindo && podeDividir && (
          <Button type="button" variant="secondary" onClick={dividir}>
            <PlusIcon /> Adicionar parte
          </Button>
        )}
        <Button type="submit" size="lg" disabled={!podeFinalizar}>
          {enviando && <Loader2Icon className="animate-spin" />}
          {falha ? "Tentar de novo" : "Finalizar venda"} <Kbd>F4</Kbd>
        </Button>
      </DialogFooter>
    </form>
  );
}
