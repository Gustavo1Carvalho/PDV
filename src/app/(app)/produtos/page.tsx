import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { exigirLoja, temPapel } from "@/lib/auth";
import { formatPercent } from "@/lib/format";
import { formatBRL, margem } from "@/lib/money";
import { formatQuantidade } from "@/lib/quantity";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Produtos" };

export default function ProdutosPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Produtos" description="Catálogo da loja. Cadastro, edição, entrada de mercadoria e importação CSV chegam na Fase 3." />
      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <ListaProdutos />
      </Suspense>
    </div>
  );
}

async function ListaProdutos() {
  const { loja } = await exigirLoja();
  // Operador não vê custo nem margem. A tela esconde as colunas, e o RLS
  // garante: para operador, a consulta de custos volta vazia.
  const veCusto = temPapel(loja.papel, "gerente");
  const supabase = await createClient();

  const [produtos, custos] = await Promise.all([
    supabase
      .from("produtos")
      .select("id, nome, unidade, preco_centavos, estoque, estoque_minimo, estoque_contado_em, combustivel, unidades_caixa, preco_caixa_centavos, categorias(nome, ordem)")
      .eq("loja_id", loja.id)
      .eq("ativo", true)
      .order("nome"),
    veCusto
      ? supabase.from("produto_custos").select("produto_id, custo_centavos").eq("loja_id", loja.id)
      : Promise.resolve({ data: [] as { produto_id: string; custo_centavos: number }[], error: null }),
  ]);
  if (produtos.error) throw new Error(`Não foi possível carregar os produtos: ${produtos.error.message}`);

  const lista = produtos.data ?? [];
  if (!lista.length) {
    return (
      <div className="rounded-2xl border bg-card">
        <EmptyState illustration="caixa" title="Nenhum produto ainda" description="O cadastro de produtos chega na Fase 3." className="py-16" />
      </div>
    );
  }

  const custoPor = new Map((custos.data ?? []).map((c) => [c.produto_id, c.custo_centavos]));
  const grupos = new Map<string, { ordem: number; itens: typeof lista }>();
  for (const p of lista) {
    const nome = p.categorias?.nome ?? "Sem categoria";
    const g = grupos.get(nome) ?? { ordem: p.categorias?.ordem ?? 999, itens: [] };
    g.itens.push(p);
    grupos.set(nome, g);
  }
  const ordenados = [...grupos.entries()].sort((a, b) => a[1].ordem - b[1].ordem);

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Produto</TableHead>
              <TableHead className="text-right">Preço</TableHead>
              <TableHead className="text-right">Estoque</TableHead>
              {veCusto && <TableHead className="text-right">Custo</TableHead>}
              {veCusto && <TableHead className="pr-5 text-right">Margem</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {ordenados.map(([categoria, { itens }]) => (
              <Grupo key={categoria} categoria={categoria} colunas={veCusto ? 5 : 3}>
                {itens.map((p) => {
                  const custo = custoPor.get(p.id);
                  const m = custo === undefined ? null : margem(p.preco_centavos, custo);
                  const estoqueMil = Math.round(Number(p.estoque) * 1000);
                  const contado = p.estoque_contado_em !== null;
                  const zerado = contado && Number(p.estoque) <= 0;
                  const baixo = contado && !zerado && Number(p.estoque) <= Number(p.estoque_minimo);
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="pl-5">
                        <span className="flex items-center gap-2">
                          <span className="font-medium">{p.nome}</span>
                          {p.combustivel && <Badge variant="outline">Combustível</Badge>}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="num flex flex-col items-end">
                          <span className="font-medium">
                            {formatBRL(p.preco_centavos)}
                            {p.unidade !== "UN" && <span className="text-xs font-normal text-muted-foreground">/{p.unidade.toLowerCase()}</span>}
                          </span>
                          {p.unidades_caixa && p.preco_caixa_centavos !== null && (
                            <span className="text-xs text-muted-foreground">
                              cx {p.unidades_caixa} un · {formatBRL(p.preco_caixa_centavos)}
                            </span>
                          )}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        {p.combustivel ? (
                          <span className="text-xs text-muted-foreground">nos tanques</span>
                        ) : !contado ? (
                          <span className="text-xs text-muted-foreground">não contado</span>
                        ) : (
                          <span
                            className={cn(
                              "num rounded-md px-1.5 py-0.5 text-sm",
                              baixo && "bg-warning-soft font-medium text-warning",
                              zerado && "bg-negative-soft font-medium text-negative",
                            )}
                          >
                            {formatQuantidade(estoqueMil, p.unidade)}
                          </span>
                        )}
                      </TableCell>
                      {veCusto && <TableCell className="num text-right text-muted-foreground">{custo === undefined ? "—" : formatBRL(custo)}</TableCell>}
                      {veCusto && (
                        <TableCell className={cn("num pr-5 text-right", m !== null && m < 0 && "text-negative")}>
                          {m === null ? "—" : formatPercent(m)}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </Grupo>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function Grupo({ categoria, colunas, children }: { categoria: string; colunas: number; children: React.ReactNode }) {
  return (
    <>
      <TableRow className="bg-muted/50 hover:bg-muted/50">
        <TableCell colSpan={colunas} className="pl-5 text-xs font-medium tracking-wider text-muted-foreground uppercase">
          {categoria}
        </TableCell>
      </TableRow>
      {children}
    </>
  );
}
