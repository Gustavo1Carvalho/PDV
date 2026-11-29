import { cn } from "@/lib/utils";
import { formatBRL, type Centavos } from "@/lib/money";
import { formatQuantidade, type Unidade } from "@/lib/quantity";

/** Produto na grade de venda. Toque inteiro adiciona ao carrinho. */
export function ProductTile({
  nome,
  preco,
  unidade,
  estoque,
  estoqueMinimo,
  onAdd,
}: {
  nome: string;
  preco: Centavos;
  unidade: Unidade;
  /** milésimos */
  estoque: number;
  /** milésimos */
  estoqueMinimo: number;
  onAdd?: () => void;
}) {
  const semEstoque = estoque <= 0;
  const baixo = !semEstoque && estoque <= estoqueMinimo;
  return (
    <button
      type="button"
      onClick={onAdd}
      className={cn(
        "flex min-h-24 flex-col justify-between gap-2 rounded-xl border bg-card p-3 text-left shadow-card transition-[border-color,transform] outline-none",
        "hover:border-foreground/20 active:scale-[0.98] focus-visible:ring-3 focus-visible:ring-ring/40",
      )}
    >
      <span className="line-clamp-2 text-sm leading-snug font-medium">{nome}</span>
      <span className="flex items-end justify-between gap-2">
        <span className="num text-base font-semibold">
          {formatBRL(preco)}
          {unidade !== "UN" && <span className="text-xs font-normal text-muted-foreground">/{unidade.toLowerCase()}</span>}
        </span>
        <span
          className={cn(
            "num rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground",
            baixo && "bg-warning-soft font-medium text-warning",
            semEstoque && "bg-negative-soft font-medium text-negative",
          )}
        >
          {semEstoque ? "sem estoque" : formatQuantidade(estoque, unidade)}
        </span>
      </span>
    </button>
  );
}
