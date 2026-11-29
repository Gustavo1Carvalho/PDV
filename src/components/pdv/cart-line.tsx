"use client";

import { MinusIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatBRL, totalItem, type Centavos } from "@/lib/money";
import { formatQuantidade, isFracionavel, MIL, type Unidade } from "@/lib/quantity";

export type CartItem = {
  /** identificador da linha no carrinho (estável, usado como key) */
  uid: string;
  /** produto */
  id: string;
  nome: string;
  /** linha secundária, ex.: "Bico 3 · Ana" */
  detalhe?: string;
  unidade: Unidade;
  preco: Centavos;
  /** milésimos */
  quantidade: number;
  /** distribuidora: venda por caixa */
  caixa?: { unidades: number; preco: Centavos };
  modo?: "UN" | "CX";
};

export function precoEfetivo(item: CartItem): Centavos {
  return item.modo === "CX" && item.caixa ? item.caixa.preco : item.preco;
}

export function CartLine({
  item,
  onQuantidade,
  onModo,
  onRemover,
}: {
  item: CartItem;
  onQuantidade: (milesimos: number) => void;
  onModo?: (modo: "UN" | "CX") => void;
  onRemover: () => void;
}) {
  const unidadeExibida: Unidade = item.modo === "CX" ? "CX" : item.unidade;
  const passo = isFracionavel(item.unidade) && item.modo !== "CX" ? 100 : MIL;
  const preco = precoEfetivo(item);

  return (
    <li className="flex animate-item-in items-center gap-3 rounded-lg px-2 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-sm font-medium" title={item.nome}>{item.nome}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {item.caixa && onModo && (
            <span role="radiogroup" aria-label="Vender por" className="flex rounded-md border bg-muted/60 p-0.5 text-[11px] font-medium">
              {(["UN", "CX"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={(item.modo ?? "UN") === m}
                  onClick={() => onModo(m)}
                  className={cn(
                    "h-5 rounded-[5px] px-2 text-muted-foreground pointer-coarse:h-9 pointer-coarse:px-3",
                    (item.modo ?? "UN") === m && "bg-card text-foreground shadow-card",
                  )}
                >
                  {m}
                </button>
              ))}
            </span>
          )}
          <span className="num truncate text-xs text-muted-foreground">
            {formatQuantidade(item.quantidade, unidadeExibida)} × {formatBRL(preco)}
            {item.modo === "CX" && item.caixa && ` (${item.caixa.unidades} un)`}
            {item.detalhe && ` · ${item.detalhe}`}
          </span>
        </span>
      </div>

      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Diminuir"
          onClick={() => onQuantidade(Math.max(passo, item.quantidade - passo))}
        >
          <MinusIcon />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Aumentar" onClick={() => onQuantidade(item.quantidade + passo)}>
          <PlusIcon />
        </Button>
      </div>

      <span key={item.quantidade} className="num w-20 animate-bump text-right text-sm font-semibold">
        {formatBRL(totalItem(preco, item.quantidade))}
      </span>

      <Button variant="ghost" size="icon-sm" aria-label={`Remover ${item.nome}`} onClick={onRemover} className="text-muted-foreground hover:text-negative">
        <Trash2Icon />
      </Button>
    </li>
  );
}
