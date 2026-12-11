"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownToLineIcon,
  ClipboardListIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  HistoryIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  TagsIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { formatPercent } from "@/lib/format";
import { formatBRL, margem } from "@/lib/money";
import { formatQuantidade } from "@/lib/quantity";
import { cn } from "@/lib/utils";
import { baixarModeloPlanilha } from "../baixar-modelo";
import type { CategoriaGestao, ProdutoGestao, TanqueGestao } from "../queries";
import { CategoriasDialog } from "./categorias-dialog";
import { EstoqueDialog, type TipoMovimento } from "./estoque-dialog";
import { AvisoExemplos } from "./exemplos";
import { HistoricoDialog } from "./historico-dialog";
import { ProdutoDialog } from "./produto-form";
import { Tanques } from "./tanques";

type Filtro = "todos" | "baixo" | "zerado" | "nao_contado" | "inativos";

export type Situacao =
  "combustivel" | "sem_controle" | "nao_contado" | "zerado" | "baixo" | "ok";

export function situacao(p: ProdutoGestao): Situacao {
  if (p.combustivel) return "combustivel";
  if (!p.controlaEstoque) return "sem_controle";
  if (!p.estoqueContado) return "nao_contado";
  if (p.estoque <= 0) return "zerado";
  if (p.estoque <= p.estoqueMinimo) return "baixo";
  return "ok";
}

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export function ProdutosGestao({
  produtos,
  categorias,
  tanques,
  podeEditar,
  veCusto,
  digitosBalanca,
  mostrarBalanca,
  segmento,
}: {
  produtos: ProdutoGestao[];
  categorias: CategoriaGestao[];
  tanques: TanqueGestao[];
  podeEditar: boolean;
  veCusto: boolean;
  digitosBalanca: number;
  mostrarBalanca: boolean;
  segmento: "comercio" | "posto" | "distribuidora";
}) {
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [editando, setEditando] = useState<ProdutoGestao | "novo" | null>(null);
  const [movimento, setMovimento] = useState<{
    tipo: TipoMovimento;
    produto: ProdutoGestao;
  } | null>(null);
  const [historico, setHistorico] = useState<ProdutoGestao | null>(null);
  const [categoriasAberto, setCategoriasAberto] = useState(false);

  const contagens = useMemo(() => {
    const ativos = produtos.filter((p) => p.ativo);
    return {
      todos: ativos.length,
      baixo: ativos.filter((p) => situacao(p) === "baixo").length,
      zerado: ativos.filter((p) => situacao(p) === "zerado").length,
      nao_contado: ativos.filter((p) => situacao(p) === "nao_contado").length,
      inativos: produtos.length - ativos.length,
    };
  }, [produtos]);

  const visiveis = useMemo(() => {
    const q = normalizar(busca.trim());
    return produtos.filter((p) => {
      if (filtro === "inativos" ? p.ativo : !p.ativo) return false;
      if (filtro !== "todos" && filtro !== "inativos" && situacao(p) !== filtro)
        return false;
      if (categoria && p.categoriaId !== categoria) return false;
      return (
        !q ||
        normalizar(p.nome).includes(q) ||
        p.codigos.some((c) => c.codigo === busca.trim()) ||
        p.codigoBalanca === busca.trim()
      );
    });
  }, [produtos, busca, categoria, filtro]);

  // Agrupa por categoria, na ordem das categorias.
  const grupos = useMemo(() => {
    const ordem = new Map(categorias.map((c, i) => [c.id, i]));
    const mapa = new Map<
      string,
      { nome: string; ordem: number; itens: ProdutoGestao[] }
    >();
    for (const p of visiveis) {
      const k = p.categoriaId ?? "_";
      const g = mapa.get(k) ?? {
        nome: p.categoria ?? "Sem categoria",
        ordem: p.categoriaId ? (ordem.get(p.categoriaId) ?? 998) : 999,
        itens: [],
      };
      g.itens.push(p);
      mapa.set(k, g);
    }
    return [...mapa.values()].sort((a, b) => a.ordem - b.ordem);
  }, [visiveis, categorias]);

  const filtros: { id: Filtro; rotulo: string }[] = [
    { id: "todos", rotulo: "Todos" },
    { id: "baixo", rotulo: "Estoque baixo" },
    { id: "zerado", rotulo: "Sem estoque" },
    { id: "nao_contado", rotulo: "Não contados" },
    { id: "inativos", rotulo: "Inativos" },
  ];
  const colunas = 3 + (veCusto ? 2 : 0) + (podeEditar ? 1 : 0);
  const exemplos = produtos.filter((p) => p.exemplo).length;
  // Loja sem produtos (fora combustíveis): o caminho é trazer a lista do dono pela planilha.
  const semProdutos = !produtos.some((p) => !p.combustivel);

  return (
    <div className="flex flex-col gap-8">
      <Tanques tanques={tanques} podeEditar={podeEditar} />

      {semProdutos && (
        <section
          className="rounded-2xl border bg-card shadow-card"
          aria-label="Comece pelos seus produtos"
        >
          <EmptyState
            illustration="busca"
            title={
              segmento === "posto"
                ? "Cadastre a conveniência"
                : "Traga a sua lista de produtos"
            }
            description={
              podeEditar
                ? "Baixe o modelo, preencha no Excel ou no Google Planilhas (nome, preço, código de barras…) e importe tudo de uma vez. Também dá para cadastrar um por um em “Novo produto”."
                : "O dono ou o gerente cadastra os produtos da loja."
            }
            action={
              podeEditar && (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button asChild size="lg">
                    <Link href="/produtos/importar">
                      <FileSpreadsheetIcon /> Importar planilha
                    </Link>
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() => baixarModeloPlanilha(segmento)}
                  >
                    <DownloadIcon /> Baixar modelo
                  </Button>
                </div>
              )
            }
            className="py-12"
          />
        </section>
      )}

      {exemplos > 0 && (
        <AvisoExemplos quantidade={exemplos} podeApagar={podeEditar} />
      )}

      <section className="flex flex-col gap-3" aria-label="Lista de produtos">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome ou código"
              className="pl-9"
              aria-label="Buscar produto"
            />
          </div>
          {podeEditar && (
            <>
              <Button
                variant="outline"
                onClick={() => setCategoriasAberto(true)}
              >
                <TagsIcon /> Categorias
              </Button>
              <Button variant="outline" asChild>
                <Link href="/produtos/importar">
                  <FileSpreadsheetIcon /> Importar planilha
                </Link>
              </Button>
              <Button onClick={() => setEditando("novo")}>
                <PlusIcon /> Novo produto
              </Button>
            </>
          )}
        </div>

        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="Filtrar por situação do estoque"
        >
          {filtros.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filtro === f.id}
              onClick={() => setFiltro(f.id)}
              className={cn(
                "h-8 rounded-full border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground pointer-coarse:h-10",
                filtro === f.id &&
                  "border-foreground/40 bg-muted text-foreground",
              )}
            >
              {f.rotulo}{" "}
              <span className="num ml-0.5 opacity-70">{contagens[f.id]}</span>
            </button>
          ))}
          {categorias.length > 0 && (
            <select
              value={categoria ?? ""}
              onChange={(e) => setCategoria(e.target.value || null)}
              aria-label="Filtrar por categoria"
              className="h-8 rounded-full border bg-card px-3 text-xs font-medium text-muted-foreground pointer-coarse:h-10"
            >
              <option value="">Todas as categorias</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          )}
        </div>

        {visiveis.length === 0 ? (
          semProdutos && !produtos.length ? null : (
            <div className="rounded-2xl border bg-card">
              <EmptyState
                illustration="busca"
                title={
                  produtos.length
                    ? "Nenhum produto encontrado"
                    : "Nenhum produto ainda"
                }
                description={
                  produtos.length
                    ? "Mude a busca ou o filtro."
                    : "Cadastre o primeiro produto ou importe uma planilha."
                }
                className="py-14"
              />
            </div>
          )
        ) : (
          <div className="@container overflow-hidden rounded-2xl border bg-card shadow-card">
            {/* Pouco espaço (celular, tablet em pé): um cartão por produto. */}
            <div className="@2xl:hidden">
              {grupos.map((g) => (
                <section key={g.nome} aria-label={g.nome}>
                  <h3 className="border-b bg-muted/50 px-4 py-2 text-xs font-medium tracking-wider text-muted-foreground uppercase">{g.nome}</h3>
                  <ul className="divide-y border-b last:border-b-0">
                    {g.itens.map((p) => (
                      <CartaoProduto
                        key={p.id}
                        p={p}
                        veCusto={veCusto}
                        podeEditar={podeEditar}
                        onEditar={() => setEditando(p)}
                        onMovimento={(tipo) => setMovimento({ tipo, produto: p })}
                        onHistorico={() => setHistorico(p)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            <div className="relative overflow-x-auto @max-2xl:hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Produto</TableHead>
                    <TableHead className="text-right">Preço</TableHead>
                    <TableHead className="text-right">Estoque</TableHead>
                    {veCusto && (
                      <TableHead className="text-right">Custo</TableHead>
                    )}
                    {veCusto && (
                      <TableHead
                        className={cn("text-right", !podeEditar && "pr-5")}
                      >
                        Margem
                      </TableHead>
                    )}
                    {podeEditar && (
                      <TableHead className="w-12 pr-3">
                        <span className="sr-only">Ações</span>
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {grupos.map((g) => (
                    <GrupoLinhas key={g.nome} nome={g.nome} colunas={colunas}>
                      {g.itens.map((p) => (
                        <LinhaProduto
                          key={p.id}
                          p={p}
                          veCusto={veCusto}
                          podeEditar={podeEditar}
                          onEditar={() => setEditando(p)}
                          onMovimento={(tipo) =>
                            setMovimento({ tipo, produto: p })
                          }
                          onHistorico={() => setHistorico(p)}
                        />
                      ))}
                    </GrupoLinhas>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </section>

      <ProdutoDialog
        produto={editando}
        categorias={categorias}
        veCusto={veCusto}
        digitosBalanca={digitosBalanca}
        mostrarBalanca={mostrarBalanca}
        onClose={() => setEditando(null)}
      />
      <EstoqueDialog alvo={movimento} onClose={() => setMovimento(null)} />
      <HistoricoDialog produto={historico} onClose={() => setHistorico(null)} />
      <CategoriasDialog
        aberto={categoriasAberto}
        categorias={categorias}
        onClose={() => setCategoriasAberto(false)}
      />
    </div>
  );
}

function GrupoLinhas({
  nome,
  colunas,
  children,
}: {
  nome: string;
  colunas: number;
  children: React.ReactNode;
}) {
  return (
    <>
      <TableRow className="bg-muted/50 hover:bg-muted/50">
        <TableCell
          colSpan={colunas}
          className="pl-5 text-xs font-medium tracking-wider text-muted-foreground uppercase"
        >
          {nome}
        </TableCell>
      </TableRow>
      {children}
    </>
  );
}

function LinhaProduto({
  p,
  veCusto,
  podeEditar,
  onEditar,
  onMovimento,
  onHistorico,
}: {
  p: ProdutoGestao;
  veCusto: boolean;
  podeEditar: boolean;
  onEditar: () => void;
  onMovimento: (t: TipoMovimento) => void;
  onHistorico: () => void;
}) {
  const m = p.custo !== null ? margem(p.preco, p.custo) : null;

  return (
    <TableRow className={cn(!p.ativo && "opacity-60")}>
      <TableCell className="pl-5">
        <span className="flex flex-col">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{p.nome}</span>
            {p.combustivel && <Badge variant="outline">Combustível</Badge>}
            {!p.ativo && <Badge variant="secondary">Inativo</Badge>}
            {p.exemplo && <Badge variant="secondary">exemplo</Badge>}
          </span>
          {(p.codigos.length > 0 || p.codigoBalanca) && (
            <span className="num text-xs text-muted-foreground">
              {[
                p.codigos[0]?.codigo,
                p.codigos.length > 1 &&
                  `+${p.codigos.length - 1} ${p.codigos.length === 2 ? "código" : "códigos"}`,
                p.codigoBalanca && `balança ${p.codigoBalanca}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </span>
      </TableCell>
      <TableCell className="text-right">
        <PrecoProduto p={p} />
      </TableCell>
      <TableCell className="text-right">
        <EstoqueProduto p={p} />
      </TableCell>
      {veCusto && (
        <TableCell className="num text-right text-muted-foreground">
          {p.custo === null ? "—" : formatBRL(p.custo)}
        </TableCell>
      )}
      {veCusto && (
        <TableCell
          className={cn(
            "num text-right",
            !podeEditar && "pr-5",
            m !== null && m < 0 && "text-negative",
          )}
        >
          {m === null ? "—" : formatPercent(m)}
        </TableCell>
      )}
      {podeEditar && (
        <TableCell className="pr-3">
          <MenuProduto p={p} onEditar={onEditar} onMovimento={onMovimento} onHistorico={onHistorico} />
        </TableCell>
      )}
    </TableRow>
  );
}

function PrecoProduto({ p }: { p: ProdutoGestao }) {
  return (
    <span className="num flex flex-col items-end">
      <span className="font-medium">
        {formatBRL(p.preco)}
        {p.unidade !== "UN" && (
          <span className="text-xs font-normal text-muted-foreground">
            /{p.unidade === "KG" ? "kg" : "L"}
          </span>
        )}
      </span>
      {p.unidadesCaixa && p.precoCaixa !== null && (
        <span className="text-xs text-muted-foreground">
          cx {p.unidadesCaixa} un · {formatBRL(p.precoCaixa)}
        </span>
      )}
    </span>
  );
}

function EstoqueProduto({ p }: { p: ProdutoGestao }) {
  const s = situacao(p);
  return (
    <>
      {s === "combustivel" ? (
        <span className="text-xs text-muted-foreground">nos tanques</span>
      ) : s === "sem_controle" ? (
        <span className="text-xs text-muted-foreground">não controla</span>
      ) : s === "nao_contado" ? (
        <span className="text-xs text-muted-foreground">não contado</span>
      ) : (
        <span
          className={cn(
            "num rounded-md px-1.5 py-0.5 text-sm",
            s === "baixo" && "bg-warning-soft font-medium text-warning",
            s === "zerado" && "bg-negative-soft font-medium text-negative",
          )}
        >
          {formatQuantidade(p.estoque, p.unidade)}
        </span>
      )}
    </>
  );
}

function MenuProduto({
  p,
  onEditar,
  onMovimento,
  onHistorico,
}: {
  p: ProdutoGestao;
  onEditar: () => void;
  onMovimento: (t: TipoMovimento) => void;
  onHistorico: () => void;
}) {
  const s = situacao(p);
  const mexeEstoque = s !== "combustivel" && s !== "sem_controle";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Ações de ${p.nome}`}
        >
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={onEditar}>
          <PencilIcon /> Editar produto
        </DropdownMenuItem>
        {mexeEstoque && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onMovimento("entrada")}>
              <ArrowDownToLineIcon /> Entrada de mercadoria
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onMovimento("contagem")}>
              <ClipboardListIcon /> Contagem
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onMovimento("ajuste")}>
              <SlidersHorizontalIcon /> Ajuste (perda, quebra…)
            </DropdownMenuItem>
          </>
        )}
        {s !== "sem_controle" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onHistorico}>
              <HistoryIcon /> Histórico
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Cartão do produto no celular: nome e preço em destaque, estoque visível, ações no "…". */
function CartaoProduto({
  p,
  veCusto,
  podeEditar,
  onEditar,
  onMovimento,
  onHistorico,
}: {
  p: ProdutoGestao;
  veCusto: boolean;
  podeEditar: boolean;
  onEditar: () => void;
  onMovimento: (t: TipoMovimento) => void;
  onHistorico: () => void;
}) {
  const m = p.custo !== null ? margem(p.preco, p.custo) : null;
  return (
    <li className={cn("flex items-start gap-3 px-4 py-3", !p.ativo && "opacity-60")}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium">{p.nome}</span>
          {p.combustivel && <Badge variant="outline">Combustível</Badge>}
          {!p.ativo && <Badge variant="secondary">Inativo</Badge>}
          {p.exemplo && <Badge variant="secondary">exemplo</Badge>}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-muted-foreground">Estoque</span>
          <EstoqueProduto p={p} />
        </span>
        {veCusto && (
          <span className="num text-xs text-muted-foreground">
            custo {p.custo === null ? "—" : formatBRL(p.custo)} · margem{" "}
            <span className={cn(m !== null && m < 0 && "text-negative")}>{m === null ? "—" : formatPercent(m)}</span>
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-start gap-1">
        <span className="pt-0.5 text-right text-base">
          <PrecoProduto p={p} />
        </span>
        {podeEditar && <MenuProduto p={p} onEditar={onEditar} onMovimento={onMovimento} onHistorico={onHistorico} />}
      </div>
    </li>
  );
}
