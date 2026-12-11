"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CopyIcon, PrinterIcon, SearchIcon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/shared/kbd";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/shared/currency-input";
import { Field } from "@/components/shared/form";
import { QuantityInput } from "@/components/shared/quantity-input";
import { formatarTelefone } from "@/lib/br";
import { formatPercent } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { buscarClientes, criarCliente } from "../actions";
import { cupomTexto, type CupomDados } from "../cupom";
import { COLUNAS, imprimirCupom, useConfigImpressora } from "../impressora";
import type { ClienteResumo, ProdutoVenda } from "../tipos";

/* ── Peso (produtos a quilo/litro) ─────────────────────────────────────────── */
export function PesoDialog({
  produto,
  inicial,
  onConfirmar,
  onClose,
}: {
  produto: ProdutoVenda | null;
  /** peso atual, ao corrigir um item do carrinho */
  inicial?: number;
  onConfirmar: (milesimos: number) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!produto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        {produto && <PesoForm key={produto.id} produto={produto} inicial={inicial ?? 0} onConfirmar={onConfirmar} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function PesoForm({ produto, inicial, onConfirmar, onClose }: { produto: ProdutoVenda; inicial: number; onConfirmar: (milesimos: number) => void; onClose: () => void }) {
  const [peso, setPeso] = useState(inicial);
  return (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (peso > 0) onConfirmar(peso);
            }}
          >
            <DialogHeader>
              <DialogTitle>{produto.nome}</DialogTitle>
              <DialogDescription>
                {formatBRL(produto.preco)} por {produto.unidade === "KG" ? "quilo" : "litro"}. Informe o {produto.unidade === "KG" ? "peso da balança" : "volume"}.
              </DialogDescription>
            </DialogHeader>
            <Field id="peso" label={produto.unidade === "KG" ? "Peso (kg)" : "Litros"}>
              <QuantityInput id="peso" unidade={produto.unidade} value={peso} onChange={setPeso} className="h-14 text-2xl" autoFocus />
            </Field>
            <p className="num text-sm text-muted-foreground">
              Total: <span className="font-medium text-foreground">{formatBRL(Math.floor((produto.preco * peso + 500) / 1000))}</span>
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Voltar</Button>
              <Button type="submit" disabled={peso <= 0}>Adicionar</Button>
            </DialogFooter>
          </form>
  );
}

/* ── Desconto ──────────────────────────────────────────────────────────────── */
export function DescontoDialog({
  aberto,
  subtotal,
  atual,
  limite,
  limitado,
  onAplicar,
  onClose,
}: {
  aberto: boolean;
  subtotal: number;
  atual: number;
  limite: number;
  limitado: boolean;
  onAplicar: (centavos: number) => void;
  onClose: () => void;
}) {
  const [valor, setValor] = useState(atual);
  const acima = valor > limite;
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!acima) onAplicar(valor);
          }}
        >
          <DialogHeader>
            <DialogTitle>Desconto</DialogTitle>
            <DialogDescription>
              {limitado ? `Seu limite é ${formatBRL(limite)} (${formatPercent(subtotal ? limite / subtotal : 0)} desta venda).` : "Desconto sobre o total da venda."}
            </DialogDescription>
          </DialogHeader>
          <Field id="desconto" label="Valor do desconto" erro={acima ? "Acima do seu limite. Peça a um gerente." : undefined}>
            <CurrencyInput id="desconto" value={valor} onChange={setValor} size="lg" autoFocus aria-invalid={acima || undefined} />
          </Field>
          <div className="flex flex-wrap gap-2">
            {[0.05, 0.1].map((p) => {
              const v = Math.floor(subtotal * p);
              return (
                <Button key={p} type="button" variant="outline" size="sm" disabled={v > limite} onClick={() => setValor(v)}>
                  {formatPercent(p).replace(",0", "")} · {formatBRL(v)}
                </Button>
              );
            })}
            {atual > 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={() => onAplicar(0)}>Remover desconto</Button>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Voltar</Button>
            <Button type="submit" disabled={acima}>Aplicar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── Cliente (busca + cadastro rápido) ─────────────────────────────────────── */
export function ClienteDialog({ aberto, onEscolher, onClose }: { aberto: boolean; onEscolher: (c: ClienteResumo) => void; onClose: () => void }) {
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<ClienteResumo[]>([]);
  const [buscando, startBusca] = useTransition();
  const [novo, setNovo] = useState<{ nome: string; telefone: string; endereco: string } | null>(null);
  const [salvando, startSalvar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;
    const t = setTimeout(() => startBusca(async () => setResultados(await buscarClientes(termo))), 250);
    return () => clearTimeout(t);
  }, [termo, aberto]);

  function salvar() {
    if (!novo) return;
    setErro(null);
    startSalvar(async () => {
      const r = await criarCliente(novo);
      if (!r.ok) return setErro(r.erro);
      toast.success("Cliente cadastrado");
      onEscolher(r.cliente);
      setNovo(null);
    });
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{novo ? "Novo cliente" : "Cliente"}</DialogTitle>
          <DialogDescription>{novo ? "Cadastro rápido. Você completa os dados depois." : "Busque pelo nome, telefone ou CPF/CNPJ."}</DialogDescription>
        </DialogHeader>
        {novo ? (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); salvar(); }}>
            {erro && <p className="text-sm text-negative" role="alert">{erro}</p>}
            <Field id="cli-nome" label="Nome">
              <Input id="cli-nome" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} autoFocus />
            </Field>
            <Field id="cli-tel" label="Telefone" opcional>
              <Input id="cli-tel" type="tel" inputMode="tel" value={novo.telefone} onChange={(e) => setNovo({ ...novo, telefone: formatarTelefone(e.target.value) })} className="num" />
            </Field>
            <Field id="cli-end" label="Endereço" opcional>
              <Input id="cli-end" value={novo.endereco} onChange={(e) => setNovo({ ...novo, endereco: e.target.value })} placeholder="Rua, número, bairro" />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNovo(null)}>Voltar</Button>
              <Button type="submit" disabled={salvando}>Cadastrar e usar</Button>
            </DialogFooter>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Nome, telefone ou documento" className="pl-9" autoFocus aria-label="Buscar cliente" />
            </div>
            <ul className="flex max-h-72 flex-col overflow-y-auto" aria-busy={buscando}>
              {resultados.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onEscolher(c)}
                    className="flex w-full flex-col items-start rounded-lg px-3 py-2.5 text-left hover:bg-muted pointer-coarse:py-3.5"
                  >
                    <span className="flex w-full items-baseline justify-between gap-2">
                      <span className="font-medium">{c.nome}</span>
                      {c.saldo > 0 && <span className="num shrink-0 text-xs text-muted-foreground">deve {formatBRL(c.saldo)}</span>}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {[c.telefone && formatarTelefone(c.telefone), c.endereco].filter(Boolean).join(" · ") || "sem telefone"}
                    </span>
                  </button>
                </li>
              ))}
              {!buscando && resultados.length === 0 && <li className="px-3 py-4 text-sm text-muted-foreground">Nenhum cliente encontrado.</li>}
            </ul>
            <Button variant="outline" onClick={() => setNovo({ nome: termo, telefone: "", endereco: "" })}>
              <UserPlusIcon /> Cadastrar novo cliente
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ── Cupom não fiscal ──────────────────────────────────────────────────────── */
export function CupomDialog({ cupom, troco, onNovaVenda }: { cupom: CupomDados | null; troco: number; onNovaVenda: () => void }) {
  const impressora = useConfigImpressora();
  const texto = cupom ? cupomTexto(cupom, COLUNAS[impressora.largura]) : "";
  const botaoNova = useRef<HTMLButtonElement>(null);
  const impresso = useRef<CupomDados | null>(null);

  const imprimir = () => imprimirCupom(impressora.largura);

  // Cursor em "Nova venda" sempre que um cupom aparece (Enter começa a próxima venda),
  // inclusive quando ele é aberto de novo pelo botão "Último cupom".
  useEffect(() => {
    if (!cupom) return;
    const id = requestAnimationFrame(() => botaoNova.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [cupom]);

  // Impressão automática (Configurações → Impressora deste caixa), uma vez por cupom.
  useEffect(() => {
    if (cupom && impressora.automatica && impresso.current !== cupom) {
      impresso.current = cupom;
      imprimirCupom(impressora.largura);
    }
  }, [cupom, impressora.automatica, impressora.largura]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Cupom copiado", { description: "Cole no WhatsApp ou onde quiser." });
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto do cupom e copie manualmente.");
    }
  }

  return (
    <Dialog open={!!cupom} onOpenChange={(o) => !o && onNovaVenda()}>
      <DialogContent className="sm:max-w-md" onOpenAutoFocus={(e) => { e.preventDefault(); botaoNova.current?.focus(); }}>
        {cupom && (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Venda nº {cupom.numero} finalizada</DialogTitle>
              <DialogDescription>
                Total {formatBRL(cupom.total)}
                {troco > 0 && <> · <span className="font-medium text-foreground">Troco {formatBRL(troco)}</span></>}
              </DialogDescription>
            </DialogHeader>
            {troco > 0 && (
              <div className="rounded-xl bg-muted px-4 py-3 text-center">
                <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Troco</p>
                <p className="num text-4xl font-semibold tracking-tight">{formatBRL(troco)}</p>
              </div>
            )}
            <pre className="cupom-papel max-h-80 overflow-auto rounded-lg border bg-card p-3 font-mono text-[11px] leading-snug whitespace-pre select-all" aria-label={`Cupom para bobina de ${impressora.largura} mm`}>
              {texto}
            </pre>
            <DialogFooter className="gap-2 sm:justify-between">
              <div className="flex gap-2">
                <Button variant="outline" onClick={imprimir}><PrinterIcon /> Imprimir</Button>
                <Button variant="outline" onClick={copiar}><CopyIcon /> Copiar</Button>
              </div>
              <Button ref={botaoNova} onClick={onNovaVenda}>Nova venda <Kbd className="pointer-coarse:hidden">Enter</Kbd></Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
