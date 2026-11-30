import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightIcon, CircleCheckIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { exigirLoja } from "@/lib/auth";
import { formatData, formatInteiro } from "@/lib/format";
import { SEGMENTO_INFO } from "@/lib/segmentos";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Painel" };

export default function PainelPage({ searchParams }: PageProps<"/painel">) {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <Suspense fallback={<PainelCarregando />}>
        <Painel searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Painel({ searchParams }: Pick<PageProps<"/painel">, "searchParams">) {
  const [{ loja, nome }, params] = await Promise.all([exigirLoja(), searchParams]);
  const supabase = await createClient();
  const contar = (tabela: "produtos" | "categorias" | "tanques") =>
    supabase.from(tabela).select("id", { count: "exact", head: true }).eq("loja_id", loja.id);

  const [produtos, categorias, tanques] = await Promise.all([
    contar("produtos"),
    contar("categorias"),
    loja.segmento === "posto" ? contar("tanques") : Promise.resolve(null),
  ]);

  const primeiroNome = nome.split(" ")[0];
  const bemVindo = params["bem-vindo"] === "1";

  const passos = [
    { titulo: "Revise preços e custos do catálogo", texto: "Confira os produtos de exemplo e ajuste para a sua loja.", href: "/produtos", fase: null },
    { titulo: "Abra o caixa e faça a primeira venda", texto: "Fundo de troco, venda, cupom e fechamento.", href: null, fase: 2 },
    { titulo: "Convide sua equipe", texto: `Cada ${SEGMENTO_INFO[loja.segmento].operadorLabel.toLowerCase()} com o próprio acesso.`, href: null, fase: 3 },
  ];

  return (
    <>
      <PageHeader title={`Olá, ${primeiroNome}`} description={`${loja.nome} · ${SEGMENTO_INFO[loja.segmento].nome}`} className="mb-0" />

      {bemVindo && (
        <div className="flex items-start gap-3 rounded-2xl border bg-card p-4 shadow-card animate-fade-up">
          <CircleCheckIcon className="mt-0.5 size-5 shrink-0 text-positive" />
          <div className="flex flex-col gap-0.5">
            <p className="font-medium">Sua loja está pronta.</p>
            <p className="text-sm text-muted-foreground">
              Carregamos {formatInteiro(produtos.count ?? 0)} produtos de exemplo em {formatInteiro(categorias.count ?? 0)} categorias.
              Os estoques começam zerados para você registrar a contagem real.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Produtos" value={formatInteiro(produtos.count ?? 0)} />
        <StatCard label="Categorias" value={formatInteiro(categorias.count ?? 0)} />
        {tanques && <StatCard label="Tanques" value={formatInteiro(tanques.count ?? 0)} />}
        {loja.status === "teste" && <StatCard label="Teste grátis até" value={formatData(loja.teste_ate)} />}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Primeiros passos</h2>
        <ol className="grid gap-3 md:grid-cols-3">
          {passos.map((p, i) => {
            const conteudo = (
              <>
                <span className="flex items-center justify-between gap-2">
                  <span className="num grid size-7 place-items-center rounded-full bg-muted text-xs font-semibold">{i + 1}</span>
                  {p.fase ? <Badge variant="secondary">Fase {p.fase}</Badge> : <ArrowRightIcon className="size-4 text-muted-foreground" />}
                </span>
                <span className="flex flex-col gap-1">
                  <span className="font-medium">{p.titulo}</span>
                  <span className="text-sm text-muted-foreground">{p.texto}</span>
                </span>
              </>
            );
            const classe = "flex h-full flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card";
            return (
              <li key={p.titulo}>
                {p.href ? (
                  <Link href={p.href} className={`${classe} transition-colors hover:border-foreground/20`}>
                    {conteudo}
                  </Link>
                ) : (
                  <div className={`${classe} opacity-70`}>{conteudo}</div>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}

function PainelCarregando() {
  return (
    <>
      <Skeleton className="h-9 w-56" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-2xl" />
        ))}
      </div>
    </>
  );
}
