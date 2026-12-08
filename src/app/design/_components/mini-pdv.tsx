"use client";

import { useMemo, useRef, useState } from "react";
import { ScanBarcodeIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BigTotal } from "@/components/pdv/big-total";
import { CartLine, precoEfetivo, type CartItem } from "@/components/pdv/cart-line";
import { novoUuid } from "@/lib/uuid";
import { FuelButton } from "@/components/pdv/fuel-button";
import { PaymentMethods, type FormaPagamento } from "@/components/pdv/payment-methods";
import { ProductTile } from "@/components/pdv/product-tile";
import { CurrencyInput } from "@/components/shared/currency-input";
import { EmptyState } from "@/components/shared/empty-state";
import { Kbd } from "@/components/shared/kbd";
import { Money } from "@/components/shared/money";
import { useHotkey } from "@/hooks/use-hotkey";
import { formatBRL, totalItem, troco } from "@/lib/money";
import { QuantityInput } from "@/components/shared/quantity-input";
import { formatQuantidade, litrosPorValor, type Unidade } from "@/lib/quantity";
import { cn } from "@/lib/utils";

type Produto = {
  id: string;
  codigo: string;
  nome: string;
  preco: number;
  unidade: Unidade;
  estoque: number;
  minimo: number;
  caixa?: { unidades: number; preco: number };
};

type Combustivel = { id: string; nome: string; preco: number; tanque: number; capacidade: number };

const COMERCIO: Produto[] = [
  { id: "c1", codigo: "7890000000017", nome: "Arroz branco tipo 1 5 kg", preco: 2790, unidade: "UN", estoque: 34000, minimo: 10000 },
  { id: "c2", codigo: "7890000000024", nome: "Feijão carioca 1 kg", preco: 879, unidade: "UN", estoque: 52000, minimo: 12000 },
  { id: "c3", codigo: "2000001", nome: "Banana prata", preco: 699, unidade: "KG", estoque: 18400, minimo: 5000 },
  { id: "c4", codigo: "2000002", nome: "Queijo muçarela fatiado", preco: 4990, unidade: "KG", estoque: 3250, minimo: 2000 },
  { id: "c5", codigo: "7890000000031", nome: "Café torrado e moído 500 g", preco: 1849, unidade: "UN", estoque: 21000, minimo: 8000 },
  { id: "c6", codigo: "7890000000048", nome: "Leite integral 1 L", preco: 549, unidade: "UN", estoque: 6000, minimo: 24000 },
  { id: "c7", codigo: "2000003", nome: "Pão francês", preco: 1690, unidade: "KG", estoque: 8700, minimo: 3000 },
  { id: "c8", codigo: "7890000000055", nome: "Detergente neutro 500 ml", preco: 279, unidade: "UN", estoque: 0, minimo: 12000 },
];

const CONVENIENCIA: Produto[] = [
  { id: "p1", codigo: "7890000000062", nome: "Água mineral 500 ml", preco: 350, unidade: "UN", estoque: 96000, minimo: 24000 },
  { id: "p2", codigo: "7890000000079", nome: "Energético 473 ml", preco: 1290, unidade: "UN", estoque: 14000, minimo: 12000 },
  { id: "p3", codigo: "7890000000086", nome: "Óleo de motor 5W30 1 L", preco: 4990, unidade: "UN", estoque: 9000, minimo: 4000 },
];

const COMBUSTIVEIS: Combustivel[] = [
  { id: "f1", nome: "Gasolina comum", preco: 629, tanque: 12_430_000, capacidade: 30_000_000 },
  { id: "f2", nome: "Gasolina aditivada", preco: 649, tanque: 8_120_000, capacidade: 15_000_000 },
  { id: "f3", nome: "Etanol", preco: 439, tanque: 9_870_000, capacidade: 15_000_000 },
  { id: "f4", nome: "Diesel S10", preco: 609, tanque: 1_940_000, capacidade: 15_000_000 },
];

const DISTRIBUIDORA: Produto[] = [
  { id: "d1", codigo: "7890000000093", nome: "Cerveja lata 350 ml", preco: 399, unidade: "UN", estoque: 1_440_000, minimo: 240_000, caixa: { unidades: 12, preco: 4490 } },
  { id: "d2", codigo: "7890000000109", nome: "Refrigerante cola 2 L", preco: 899, unidade: "UN", estoque: 180_000, minimo: 60_000, caixa: { unidades: 6, preco: 4990 } },
  { id: "d3", codigo: "7890000000116", nome: "Água mineral 1,5 L", preco: 299, unidade: "UN", estoque: 48_000, minimo: 60_000, caixa: { unidades: 6, preco: 1590 } },
  { id: "d4", codigo: "7890000000123", nome: "Cerveja long neck 330 ml", preco: 549, unidade: "UN", estoque: 480_000, minimo: 96_000, caixa: { unidades: 24, preco: 11990 } },
  { id: "d5", codigo: "7890000000130", nome: "Gelo em cubos 5 kg", preco: 1200, unidade: "UN", estoque: 40_000, minimo: 10_000 },
];

type Segmento = "comercio" | "posto" | "distribuidora";

export function MiniPdv() {
  const [segmento, setSegmento] = useState<Segmento>("posto");
  const [itens, setItens] = useState<CartItem[]>([]);
  const [busca, setBusca] = useState("");
  const [pagamento, setPagamento] = useState<FormaPagamento | null>(null);
  const [recebido, setRecebido] = useState(0);
  const [numero, setNumero] = useState(1025);
  const buscaRef = useRef<HTMLInputElement>(null);

  // Posto
  const [combustivel, setCombustivel] = useState<string | null>("f1");
  const [modoPosto, setModoPosto] = useState<"valor" | "litros">("valor");
  const [valorPosto, setValorPosto] = useState(5000);
  const [litros, setLitros] = useState(20000);
  const [frentista, setFrentista] = useState("ana");
  const [bico, setBico] = useState("3");

  const produtos = segmento === "comercio" ? COMERCIO : segmento === "posto" ? CONVENIENCIA : DISTRIBUIDORA;
  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return produtos;
    return produtos.filter((p) => p.nome.toLowerCase().includes(q) || p.codigo === q);
  }, [busca, produtos]);

  const total = itens.reduce((s, i) => s + totalItem(precoEfetivo(i), i.quantidade), 0);
  const qtdItens = itens.length;
  const trocoValor = troco(total, recebido);

  function adicionar(p: Produto) {
    const passo = p.unidade === "KG" || p.unidade === "L" ? 500 : 1000; // demo: 500 g por toque
    setItens((atual) => {
      const existente = atual.find((i) => i.id === p.id && i.modo !== "CX");
      if (existente) return atual.map((i) => (i === existente ? { ...i, quantidade: i.quantidade + passo } : i));
      return [{ uid: novoUuid(), id: p.id, nome: p.nome, unidade: p.unidade, preco: p.preco, quantidade: passo, caixa: p.caixa, modo: "UN" }, ...atual];
    });
  }

  const comb = COMBUSTIVEIS.find((c) => c.id === combustivel);
  const litrosCalc = comb
    ? modoPosto === "valor"
      ? litrosPorValor(valorPosto, comb.preco)
      : litros
    : 0;

  function adicionarAbastecimento() {
    if (!comb || litrosCalc <= 0) return;
    setItens((atual) => [
      {
        uid: novoUuid(),
        id: comb.id,
        nome: comb.nome,
        detalhe: `bico ${bico} · ${{ ana: "Ana", joao: "João", marcos: "Marcos" }[frentista]}`,
        unidade: "L",
        preco: comb.preco,
        quantidade: litrosCalc,
      },
      ...atual,
    ]);
  }

  function limpar() {
    setItens([]);
    setPagamento(null);
    setRecebido(0);
  }

  const motivoBloqueio =
    qtdItens === 0
      ? "Adicione itens para finalizar"
      : !pagamento
        ? "Escolha a forma de pagamento"
        : pagamento === "prazo"
          ? "Venda a prazo exige um cliente"
          : pagamento === "dinheiro" && trocoValor < 0
            ? "Valor recebido menor que o total"
            : null;

  function finalizar() {
    if (motivoBloqueio) {
      toast.error(motivoBloqueio);
      return;
    }
    toast.success(`Venda nº ${numero.toLocaleString("pt-BR")} finalizada`, {
      description: `${formatBRL(total)} · ${pagamento === "dinheiro" ? `troco ${formatBRL(trocoValor)}` : pagamento?.toUpperCase()}`,
    });
    setNumero((n) => n + 1);
    limpar();
  }

  useHotkey("F2", () => buscaRef.current?.focus());
  useHotkey("F4", finalizar);
  useHotkey("Escape", () => {
    if (itens.length) {
      limpar();
      toast("Venda cancelada", { description: "O carrinho foi esvaziado." });
    }
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* Coluna esquerda: catálogo */}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={segmento} onValueChange={(v) => { setSegmento(v as Segmento); setBusca(""); }}>
            <TabsList>
              <TabsTrigger value="comercio">Comércio</TabsTrigger>
              <TabsTrigger value="posto">Posto</TabsTrigger>
              <TabsTrigger value="distribuidora">Distribuidora</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="relative min-w-56 flex-1">
            <ScanBarcodeIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={buscaRef}
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filtrados[0]) {
                  adicionar(filtrados[0]);
                  setBusca("");
                }
              }}
              placeholder="Buscar produto ou ler código de barras"
              aria-label="Buscar produto"
              className="h-11 pr-12 pl-9"
            />
            <Kbd className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground">F2</Kbd>
          </div>
        </div>

        {segmento === "posto" && (
          <div className="flex flex-col gap-3 rounded-2xl border bg-muted/40 p-3">
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {COMBUSTIVEIS.map((c) => (
                <FuelButton
                  key={c.id}
                  nome={c.nome}
                  precoLitro={c.preco}
                  tanque={c.tanque}
                  capacidade={c.capacidade}
                  selected={combustivel === c.id}
                  onSelect={() => setCombustivel(c.id)}
                />
              ))}
            </div>
            {comb && (
              <div className="grid items-end gap-3 rounded-xl border bg-card p-3 sm:grid-cols-[auto_1fr_auto_auto_auto]">
                <div className="flex flex-col gap-1.5">
                  <Label>Vender por</Label>
                  <div role="radiogroup" className="flex h-11 rounded-lg border bg-muted/60 p-0.5 text-sm font-medium">
                    {(["valor", "litros"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={modoPosto === m}
                        onClick={() => setModoPosto(m)}
                        className={cn("rounded-md px-4 text-muted-foreground", modoPosto === m && "bg-card text-foreground shadow-card")}
                      >
                        {m === "valor" ? "R$" : "Litros"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="posto-valor">
                    {modoPosto === "valor" ? "Valor" : "Litros"}{" "}
                    <span className="num font-normal text-muted-foreground">
                      ={" "}
                      {modoPosto === "valor"
                        ? formatQuantidade(litrosCalc, "L")
                        : formatBRL(totalItem(comb.preco, litrosCalc))}
                    </span>
                  </Label>
                  {modoPosto === "valor" ? (
                    <CurrencyInput id="posto-valor" value={valorPosto} onChange={setValorPosto} className="h-11 text-base" />
                  ) : (
                    <QuantityInput id="posto-valor" unidade="L" value={litros} onChange={setLitros} className="h-11 text-base" />
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Bico</Label>
                  <Select value={bico} onValueChange={setBico}>
                    <SelectTrigger className="h-11 w-20">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["1", "2", "3", "4", "5", "6"].map((b) => (
                        <SelectItem key={b} value={b}>{b}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Frentista</Label>
                  <Select value={frentista} onValueChange={setFrentista}>
                    <SelectTrigger className="h-11 w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ana">Ana</SelectItem>
                      <SelectItem value="joao">João</SelectItem>
                      <SelectItem value="marcos">Marcos</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button size="lg" onClick={adicionarAbastecimento} disabled={litrosCalc <= 0}>
                  Adicionar
                </Button>
              </div>
            )}
            <p className="px-1 text-xs font-medium tracking-wider text-muted-foreground uppercase">Conveniência</p>
          </div>
        )}

        {filtrados.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {filtrados.map((p) => (
              <ProductTile
                key={p.id}
                nome={p.nome}
                preco={p.preco}
                unidade={p.unidade}
                estoque={p.estoque}
                estoqueMinimo={p.minimo}
                onAdd={() => adicionar(p)}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            illustration="busca"
            title="Nenhum produto encontrado"
            description={`Não achamos "${busca}". Confira o nome ou leia o código de barras de novo.`}
          />
        )}
      </div>

      {/* Coluna direita: carrinho */}
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-4 shadow-card lg:sticky lg:top-20 lg:self-start">
        <BigTotal value={total} detail={`${qtdItens} ${qtdItens === 1 ? "item" : "itens"}`} />

        <div className="-mx-2 max-h-72 min-h-40 overflow-y-auto border-y py-1">
          {itens.length ? (
            <ul className="flex flex-col divide-y">
              {itens.map((item) => (
                <CartLine
                  key={item.uid}
                  item={item}
                  onQuantidade={(q) => setItens((a) => a.map((i) => (i.uid === item.uid ? { ...i, quantidade: q } : i)))}
                  onModo={(m) => setItens((a) => a.map((i) => (i.uid === item.uid ? { ...i, modo: m, quantidade: 1000 } : i)))}
                  onRemover={() => setItens((a) => a.filter((i) => i.uid !== item.uid))}
                />
              ))}
            </ul>
          ) : (
            <EmptyState illustration="carrinho" title="Carrinho vazio" description="Toque em um produto ou leia um código de barras." className="py-6" />
          )}
        </div>

        <PaymentMethods value={pagamento} onChange={setPagamento} />

        {pagamento === "dinheiro" && (
          <div className="grid animate-fade-up grid-cols-2 items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="recebido">Valor recebido</Label>
              <CurrencyInput id="recebido" value={recebido} onChange={setRecebido} className="h-11 text-base" />
            </div>
            <div className="flex flex-col items-end gap-1 pb-2">
              <span className="text-xs text-muted-foreground">{trocoValor < 0 ? "Falta" : "Troco"}</span>
              <Money value={trocoValor} className="text-xl font-semibold" />
            </div>
          </div>
        )}

        {pagamento === "prazo" && (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            Venda a prazo exige um cliente cadastrado. Na tela real, aqui aparece a busca de clientes.
          </p>
        )}

        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Button size="xl" onClick={finalizar} aria-disabled={!!motivoBloqueio} className={cn(motivoBloqueio && "opacity-60")}>
            Finalizar venda <Kbd>F4</Kbd>
          </Button>
          <Button size="xl" variant="outline" onClick={limpar} className="font-medium">
            Cancelar <Kbd>Esc</Kbd>
          </Button>
        </div>
        {motivoBloqueio && <p className="-mt-2 text-center text-xs text-muted-foreground">{motivoBloqueio}</p>}
      </div>
    </div>
  );
}
