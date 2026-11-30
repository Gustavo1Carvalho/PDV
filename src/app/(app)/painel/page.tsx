import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightIcon, CircleCheckIcon, LockOpenIcon, ShoppingCartIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { Delta } from "@/components/shared/delta";
import { Money } from "@/components/shared/money";
import { StatCard } from "@/components/shared/stat-card";
import { getPainelHoje, type PainelHoje } from "@/features/painel/queries";
import { exigirLoja, type LojaDoUsuario } from "@/lib/auth";
import { formatHora, formatInteiro } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME, FORMAS } from "@/lib/pagamentos";
import { formatQuantidade } from "@/lib/quantity";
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
  const hoje = await getPainelHoje(loja.id);
  const primeiroNome = nome.split(" ")[0];

  return (
    <>
      <PageHeader title={`Olá, ${primeiroNome}`} description={`${loja.nome} · ${SEGMENTO_INFO[loja.segmento].nome}`} className="mb-0" />
      {!hoje.ja_vendeu && <PrimeirosPassos loja={loja} bemVindo={params["bem-vindo"] === "1"} />}
      <Hoje hoje={hoje} posto={loja.segmento === "posto"} />
    </>
  );
}

// ── Hoje ──────────────────────────────────────────────────────────────────────

function Hoje({ hoje, posto }: { hoje: PainelHoje; posto: boolean }) {
  const ticket = hoje.vendas ? Math.round(hoje.total / hoje.vendas) : 0;
  const ticketAnterior = hoje.anterior.vendas ? Math.round(hoje.anterior.total / hoje.anterior.vendas) : 0;
  const litros = hoje.combustiveis.reduce((s, c) => s + c.litros, 0);
  const comparacao = <span>vs. mesmo dia da semana passada, até esta hora</span>;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="titulo-hoje">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="titulo-hoje" className="text-lg font-semibold tracking-tight">
          {hoje.escopo === "loja" ? "Hoje na loja" : "Suas vendas hoje"}
        </h2>
        <Button asChild size="sm" variant="outline">
          <Link href="/vender">
            <ShoppingCartIcon /> Vender <kbd className="ml-1 text-[11px] text-muted-foreground">F2</kbd>
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Vendido hoje"
          value={formatBRL(hoje.total)}
          delta={<Delta atual={hoje.total} anterior={hoje.anterior.total} />}
          hint={comparacao}
          className="col-span-2 lg:col-span-1"
        />
        <StatCard label="Vendas" value={formatInteiro(hoje.vendas)} delta={<Delta atual={hoje.vendas} anterior={hoje.anterior.vendas} />} />
        <StatCard
          label="Ticket médio"
          value={formatBRL(ticket)}
          delta={hoje.vendas > 0 ? <Delta atual={ticket} anterior={ticketAnterior} /> : undefined}
        />
        {posto ? (
          <StatCard label="Litros hoje" value={formatQuantidade(Math.round(litros * 1000), "L")} />
        ) : (
          <StatCard label="Caixas abertos" value={formatInteiro(hoje.caixas_abertos.length)} />
        )}
      </div>

      {posto ? (
        <div className="grid gap-3 md:grid-cols-2">
          <PorForma hoje={hoje} />
          <Combustiveis hoje={hoje} />
          <CaixasAbertos hoje={hoje} />
          <Ultimas hoje={hoje} />
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-3">
          <PorForma hoje={hoje} />
          <CaixasAbertos hoje={hoje} />
          <Ultimas hoje={hoje} />
        </div>
      )}
    </section>
  );
}

function Cartao({ titulo, acao, children }: { titulo: string; acao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{titulo}</h3>
        {acao}
      </div>
      {children}
    </section>
  );
}

function PorForma({ hoje }: { hoje: PainelHoje }) {
  const maior = Math.max(1, ...FORMAS.map((f) => hoje.por_forma[f] ?? 0));
  return (
    <Cartao titulo="Por forma de pagamento">
      <ul className="flex flex-col gap-3 pt-1 text-sm">
        {FORMAS.map((f) => {
          const v = hoje.por_forma[f] ?? 0;
          return (
            <li key={f} className="flex flex-col gap-1.5">
              <span className="flex justify-between gap-2">
                <span>{FORMA_NOME[f]}</span>
                <span className="num font-medium">{formatBRL(v)}</span>
              </span>
              <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <span className="block h-full rounded-full bg-foreground/25" style={{ width: `${(v / maior) * 100}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}

function CaixasAbertos({ hoje }: { hoje: PainelHoje }) {
  return (
    <Cartao
      titulo={hoje.escopo === "loja" ? "Caixas abertos" : "Seu caixa"}
      acao={
        <Link href="/caixa" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
          Ver caixa
        </Link>
      }
    >
      {hoje.caixas_abertos.length ? (
        <ul className="flex flex-col divide-y text-sm">
          {hoje.caixas_abertos.map((c) => (
            <li key={c.caixa_id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{c.operador}</span>
                <span className="num text-xs text-muted-foreground">
                  Caixa nº {c.numero} · desde {formatHora(c.aberto_em)}
                </span>
              </span>
              <span className="flex flex-col items-end">
                <Money value={c.total} className="font-medium" />
                <span className="num text-xs text-muted-foreground">
                  {c.vendas} {c.vendas === 1 ? "venda" : "vendas"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-3 py-2 text-sm text-muted-foreground">
          <p>Nenhum caixa aberto agora.</p>
          <Button asChild size="sm" variant="outline">
            <Link href="/caixa">
              <LockOpenIcon /> Abrir caixa
            </Link>
          </Button>
        </div>
      )}
    </Cartao>
  );
}

function Combustiveis({ hoje }: { hoje: PainelHoje }) {
  return (
    <Cartao titulo="Combustíveis hoje">
      {!hoje.combustiveis.length && <p className="py-2 text-sm text-muted-foreground">Nenhum abastecimento hoje ainda.</p>}
      <ul className="flex flex-col divide-y text-sm">
        {hoje.combustiveis.map((c) => (
          <li key={c.nome} className="flex items-center justify-between gap-3 py-2.5">
            <span className="flex flex-col">
              <span className="font-medium">{c.nome}</span>
              <span className="num text-xs text-muted-foreground">{formatQuantidade(Math.round(c.litros * 1000), "L")}</span>
            </span>
            <Money value={c.total} className="font-medium" />
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

function Ultimas({ hoje }: { hoje: PainelHoje }) {
  return (
    <Cartao titulo="Últimas vendas">
      {hoje.ultimas.length ? (
        <ul className="flex flex-col divide-y text-sm">
          {hoje.ultimas.map((v) => (
            <li key={v.venda_id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="flex min-w-0 flex-col">
                <span className="num font-medium">
                  Nº {v.numero} <span className="font-normal text-muted-foreground">· {formatHora(v.criada_em)}</span>
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {v.itens} {v.itens === 1 ? "item" : "itens"} · {(v.formas ?? []).map((f) => FORMA_NOME[f]).join(" + ")}
                </span>
              </span>
              <Money value={v.total} className="font-medium" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-muted-foreground">Nenhuma venda hoje ainda.</p>
      )}
    </Cartao>
  );
}

// ── Primeiros passos (some depois da primeira venda) ─────────────────────────

async function PrimeirosPassos({ loja, bemVindo }: { loja: LojaDoUsuario; bemVindo: boolean }) {
  const supabase = await createClient();
  const contar = (tabela: "produtos" | "categorias") =>
    supabase.from(tabela).select("id", { count: "exact", head: true }).eq("loja_id", loja.id);
  const [produtos, categorias] = await Promise.all([contar("produtos"), contar("categorias")]);

  const passos = [
    { titulo: "Revise preços e custos do catálogo", texto: "Confira os produtos de exemplo e ajuste para a sua loja.", href: "/produtos", fase: null },
    { titulo: "Abra o caixa e faça a primeira venda", texto: "Fundo de troco, venda, cupom e fechamento.", href: "/vender", fase: null },
    { titulo: "Convide sua equipe", texto: `Cada ${SEGMENTO_INFO[loja.segmento].operadorLabel.toLowerCase()} com o próprio acesso.`, href: null, fase: 3 },
  ];

  return (
    <>
      {bemVindo && (
        <div className="flex items-start gap-3 rounded-2xl border bg-card p-4 shadow-card animate-fade-up">
          <CircleCheckIcon className="mt-0.5 size-5 shrink-0 text-positive" />
          <div className="flex flex-col gap-0.5">
            <p className="font-medium">Sua loja está pronta.</p>
            <p className="text-sm text-muted-foreground">
              Carregamos {formatInteiro(produtos.count ?? 0)} produtos de exemplo em {formatInteiro(categorias.count ?? 0)} categorias. O estoque
              ainda não foi contado: enquanto isso, a venda não avisa falta de produto.
            </p>
          </div>
        </div>
      )}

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
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-64 rounded-2xl" />
        ))}
      </div>
    </>
  );
}
