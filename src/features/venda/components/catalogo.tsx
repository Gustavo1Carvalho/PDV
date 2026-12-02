"use client";

import { forwardRef, useMemo, useState } from "react";
import { ScanBarcodeIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { Kbd } from "@/components/shared/kbd";
import { formatBRL } from "@/lib/money";
import { formatQuantidade } from "@/lib/quantity";
import { cn } from "@/lib/utils";
import { economiaCaixa } from "../carrinho";
import type { Categoria, ProdutoVenda } from "../tipos";

const normalizar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Busca instantânea + leitor de código de barras (Enter adiciona) + categorias + grade. */
export const Catalogo = forwardRef<
  HTMLInputElement,
  {
    produtos: ProdutoVenda[];
    categorias: Categoria[];
    mostrarCaixa: boolean;
    onAdicionar: (p: ProdutoVenda) => void;
    /** distribuidora: botão "+ CX" no cartão */
    onAdicionarCaixa?: (p: ProdutoVenda) => void;
    /** código lido/digitado (produto, etiqueta de balança ou código novo): a tela decide */
    onCodigoLido: (codigo: string) => void;
    /** ao lado da busca (ex.: botão da câmera) */
    acaoExtra?: React.ReactNode;
  }
>(function Catalogo({ produtos, categorias, mostrarCaixa, onAdicionar, onAdicionarCaixa, onCodigoLido, acaoExtra }, ref) {
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState<string | null>(null);
  // Tablet: a busca fica sempre com foco (para o leitor), mas o teclado da tela
  // só aparece quando a pessoa toca no campo.
  const [teclado, setTeclado] = useState(false);

  const usadas = useMemo(() => categorias.filter((c) => produtos.some((p) => p.categoriaId === c.id)), [categorias, produtos]);

  const filtrados = useMemo(() => {
    const q = normalizar(busca.trim());
    return produtos.filter(
      (p) => (!categoria || p.categoriaId === categoria) && (!q || normalizar(p.nome).includes(q) || p.codigos.includes(busca.trim())),
    );
  }, [busca, categoria, produtos]);

  function aoEnter() {
    const codigo = busca.trim();
    if (!codigo) return;
    // Leitor de código de barras (código exato, ou só dígitos com 6 ou mais).
    if (produtos.some((x) => x.codigos.includes(codigo)) || /^\d{6,}$/.test(codigo)) {
      onCodigoLido(codigo);
      setBusca("");
      return;
    }
    // Busca por nome: Enter adiciona o primeiro resultado.
    if (filtrados[0]) {
      onAdicionar(filtrados[0]);
      setBusca("");
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <ScanBarcodeIcon className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={ref}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                aoEnter();
              }
            }}
            onPointerDown={() => setTeclado(true)}
            onBlur={() => setTeclado(false)}
            inputMode={teclado ? "search" : "none"}
            enterKeyHint="search"
            placeholder="Buscar produto ou ler código de barras"
            aria-label="Buscar produto ou ler código de barras"
            autoComplete="off"
            className="h-12 pr-12 pl-10 text-base pointer-coarse:h-12"
          />
          <Kbd className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground">F2</Kbd>
        </div>
        {acaoExtra}
      </div>

      {usadas.length > 1 && (
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="toolbar" aria-label="Categorias">
          {[{ id: null, nome: "Todas" }, ...usadas].map((c) => (
            <button
              key={c.id ?? "todas"}
              type="button"
              aria-pressed={categoria === c.id}
              onClick={() => setCategoria(c.id)}
              className={cn(
                "h-9 shrink-0 rounded-full border bg-card px-3.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground pointer-coarse:h-11",
                categoria === c.id && "border-brand bg-brand-soft text-brand-soft-foreground",
              )}
            >
              {c.nome}
            </button>
          ))}
        </div>
      )}

      {filtrados.length ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          {filtrados.map((p) => (
            <Tile
              key={p.id}
              p={p}
              mostrarCaixa={mostrarCaixa}
              onClick={() => onAdicionar(p)}
              onCaixa={onAdicionarCaixa && p.unidadesCaixa && p.precoCaixa !== null ? () => onAdicionarCaixa(p) : undefined}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          illustration="busca"
          title="Nenhum produto encontrado"
          description={busca ? `Não achamos “${busca}”. Confira o nome ou leia o código de novo.` : "Nenhum produto nesta categoria."}
        />
      )}
    </div>
  );
});

function Tile({ p, mostrarCaixa, onClick, onCaixa }: { p: ProdutoVenda; mostrarCaixa: boolean; onClick: () => void; onCaixa?: () => void }) {
  // Estoque nunca contado: não mostra nada (vermelho só quando zerou de verdade).
  const mostraEstoque = p.controlaEstoque && p.estoqueContado;
  const semEstoque = mostraEstoque && p.estoque <= 0;
  const baixo = mostraEstoque && !semEstoque && p.estoque <= p.estoqueMinimo;
  const temCaixa = mostrarCaixa && p.unidadesCaixa && p.precoCaixa !== null;
  const economia = temCaixa ? economiaCaixa(p.unidadesCaixa, p.preco, p.precoCaixa) : 0;

  return (
    <div className="flex min-h-24 flex-col overflow-hidden rounded-xl border bg-card shadow-card transition-[border-color] hover:border-foreground/20">
      <button
        type="button"
        onClick={onClick}
        aria-label={`${p.nome}, ${formatBRL(p.preco)}${p.unidade !== "UN" ? ` por ${p.unidade === "KG" ? "quilo" : "litro"}` : ""}`}
        className="flex flex-1 flex-col justify-between gap-2 p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset active:scale-[0.98]"
      >
        <span className="line-clamp-2 text-sm leading-snug font-medium">{p.nome}</span>
        <span className="flex items-end justify-between gap-2">
          <span className="num text-base font-semibold">
            {formatBRL(p.preco)}
            {p.unidade !== "UN" && <span className="text-xs font-normal text-muted-foreground">/{p.unidade.toLowerCase()}</span>}
          </span>
          {mostraEstoque && (
            <span
              className={cn(
                "num rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground",
                baixo && "bg-warning-soft font-medium text-warning",
                semEstoque && "bg-negative-soft font-medium text-negative",
              )}
            >
              {semEstoque ? "sem estoque" : formatQuantidade(p.estoque, p.unidade)}
            </span>
          )}
        </span>
      </button>
      {temCaixa && (
        <div className="flex items-center justify-between gap-2 border-t bg-muted/40 py-1.5 pr-1.5 pl-3">
          <span className="num flex min-w-0 flex-col text-xs leading-tight">
            <span className="text-muted-foreground">
              cx {p.unidadesCaixa} · <span className="font-medium text-foreground">{formatBRL(p.precoCaixa!)}</span>
            </span>
            {economia > 0 && <span className="text-positive">economia de {formatBRL(economia)}</span>}
          </span>
          {onCaixa && (
            <button
              type="button"
              onClick={onCaixa}
              aria-label={`Adicionar 1 caixa de ${p.nome} (${p.unidadesCaixa} unidades)`}
              className="h-8 shrink-0 rounded-lg border bg-card px-2.5 text-xs font-semibold outline-none hover:border-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/40 active:scale-[0.97] pointer-coarse:h-11 pointer-coarse:px-3.5"
            >
              + CX
            </button>
          )}
        </div>
      )}
    </div>
  );
}
