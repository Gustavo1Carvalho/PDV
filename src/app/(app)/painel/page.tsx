import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightIcon, CircleCheckIcon, LockOpenIcon, ShoppingCartIcon, TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { Delta } from "@/components/shared/delta";
import { Money } from "@/components/shared/money";
import { StatCard } from "@/components/shared/stat-card";
import { getPainelHoje, type PainelHoje } from "@/features/painel/queries";
import { exigirLoja, temPapel, type LojaDoUsuario } from "@/lib/auth";
import { formatDiaHora, formatHora, formatInteiro } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME, FORMAS } from "@/lib/pagamentos";
import { formatQuantidade } from "@/lib/quantity";
import { SEGMENTO_INFO } from "@/lib/segmentos";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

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
  const hoje = await getPainelHoje(loja.id, temPapel(loja.papel, "gerente"));
  const primeiroNome = nome.split(" ")[0];

  return (
    <>
      <PageHeader title={`Olá, ${primeiroNome}`} description={`${loja.nome} · ${SEGMENTO_INFO[loja.segmento].nome}`} className="mb-0" />
      {!hoje.ja_vendeu && <PrimeirosPassos loja={loja} bemVindo={params["bem-vindo"] === "1"} />}
      <Hoje hoje={hoje} posto={loja.segmento === "posto"} distribuidora={loja.segmento === "distribuidora"} />
    </>
  );
}

// ── A prazo e entregas ────────────────────────────────────────────────────────

/**
 * "A prazo em aberto" (gerente/dono: tudo o que falta receber, não só hoje),
 * fiado recebido hoje e, na distribuidora, as entregas de hoje.
 */
function Contas({ hoje, distribuidora }: { hoje: PainelHoje; distribuidora: boolean }) {
  const { a_prazo: aPrazo, recebido_hoje: recebido, entregas, fiado_atrasado: atrasado } = hoje;
  const mostrarRecebido = !aPrazo && recebido.total > 0;
  if (!aPrazo && !distribuidora && !mostrarRecebido) return null;
  const qtd = (n: number, um: string, varios: string) => `${formatInteiro(n)} ${n === 1 ? um : varios}`;

  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Contas a receber e entregas">
      {aPrazo && (
        <Link href="/clientes?situacao=devendo" className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40" aria-label={`A prazo em aberto: ${formatBRL(aPrazo.total)}. Ver clientes devendo`}>
          <StatCard
            label="A prazo em aberto"
            value={formatBRL(aPrazo.total)}
            hint={
              <span>
                {aPrazo.clientes ? qtd(aPrazo.clientes, "cliente devendo", "clientes devendo") : "ninguém devendo"}
                {recebido.total > 0 && ` · recebido hoje ${formatBRL(recebido.total)}`}
              </span>
            }
            className="h-full transition-colors hover:border-foreground/20"
          />
        </Link>
      )}
      {atrasado && atrasado.clientes > 0 && (
        <Link
          href="/clientes?situacao=atrasados"
          className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          aria-label={`${atrasado.clientes} ${atrasado.clientes === 1 ? "cliente" : "clientes"} há 30 dias ou mais sem pagar, ${formatBRL(atrasado.total)}. Ver e cobrar`}
        >
          <StatCard
            label="30+ dias sem pagar"
            value={formatBRL(atrasado.total)}
            hint={<span className="font-medium text-warning">{qtd(atrasado.clientes, "cliente para cobrar", "clientes para cobrar")}</span>}
            className="h-full border-warning/40 transition-colors hover:border-warning"
          />
        </Link>
      )}
      {mostrarRecebido && (
        <StatCard label="Fiado recebido hoje" value={formatBRL(recebido.total)} hint={<span>{qtd(recebido.quantidade, "pagamento", "pagamentos")}</span>} />
      )}
      {distribuidora && (
        <StatCard
          label="Entregas hoje"
          value={formatBRL(entregas.total)}
          hint={<span>{entregas.vendas ? `${qtd(entregas.vendas, "entrega", "entregas")} · taxas ${formatBRL(entregas.taxas)}` : "nenhuma entrega ainda"}</span>}
        />
      )}
    </section>
  );
}

// ── Hoje ──────────────────────────────────────────────────────────────────────

function Hoje({ hoje, posto, distribuidora }: { hoje: PainelHoje; posto: boolean; distribuidora: boolean }) {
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

      <AvisoCaixasAntigos hoje={hoje} />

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
          <StatCard label="Caixas abertos" value={formatInteiro(hoje.caixas_hoje.filter((c) => c.aberto).length)} />
        )}
      </div>

      <Contas hoje={hoje} distribuidora={distribuidora} />

      {posto ? (
        <div className="grid gap-3 md:grid-cols-2">
          <PorForma hoje={hoje} />
          <Combustiveis hoje={hoje} />
          <CaixasDeHoje hoje={hoje} />
          <Ultimas hoje={hoje} />
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-3">
          <PorForma hoje={hoje} />
          <CaixasDeHoje hoje={hoje} />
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

/**
 * Caixas de hoje: abertos (primeiro) e fechados hoje (em cinza). A soma do
 * vendido hoje deles é sempre o "Vendido hoje" do topo.
 */
function CaixasDeHoje({ hoje }: { hoje: PainelHoje }) {
  const caixas = hoje.caixas_hoje;
  const algumAberto = caixas.some((c) => c.aberto);
  return (
    <Cartao
      titulo={hoje.escopo === "loja" ? "Caixas de hoje" : "Seus caixas de hoje"}
      acao={
        <Link href="/caixa" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
          Ver caixa
        </Link>
      }
    >
      {caixas.length > 0 && (
        <ul className="flex flex-col divide-y text-sm" aria-label="Caixas de hoje">
          {caixas.map((c) => (
            <li key={c.caixa_id} className={cn("flex items-center justify-between gap-3 py-2.5", !c.aberto && "text-muted-foreground")}>
              <span className="flex min-w-0 flex-col">
                <span className={cn("truncate", c.aberto && "font-medium")}>{c.operador}</span>
                <span className={cn("num text-xs text-muted-foreground", c.dia_anterior && "font-medium text-warning")}>
                  Caixa nº {c.numero} ·{" "}
                  {c.aberto
                    ? c.dia_anterior
                      ? `aberto desde ${formatDiaHora(c.aberto_em)}`
                      : `aberto desde ${formatHora(c.aberto_em)}`
                    : `${formatHora(c.aberto_em)} – fechado às ${formatHora(c.fechado_em!)}`}
                </span>
              </span>
              <span className="flex flex-col items-end">
                <Money value={c.total_hoje} className={cn(c.aberto && "font-medium")} />
                <span className="num text-xs text-muted-foreground">
                  {c.vendas_hoje} {c.vendas_hoje === 1 ? "venda hoje" : "vendas hoje"}
                </span>
                {c.dia_anterior && <span className="num text-xs text-muted-foreground">{formatBRL(c.total)} desde a abertura</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {caixas.length > 1 && (
        <p className="flex items-center justify-between gap-3 border-t pt-2.5 text-sm">
          <span className="text-muted-foreground">Total dos caixas hoje</span>
          <Money value={caixas.reduce((t, c) => t + c.total_hoje, 0)} className="font-medium" />
        </p>
      )}
      {!algumAberto && (
        <div className="flex flex-col items-start gap-3 py-2 text-sm text-muted-foreground">
          <p>{caixas.length ? "Nenhum caixa aberto agora." : "Nenhum caixa hoje ainda."}</p>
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
    <Cartao
      titulo="Últimas vendas"
      acao={
        <Link href="/vendas" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
          Ver todas
        </Link>
      }
    >
      {hoje.ultimas.length ? (
        <ul className="flex flex-col divide-y text-sm">
          {hoje.ultimas.map((v) => (
            <li key={v.venda_id} className="relative flex items-center justify-between gap-3 py-2.5">
              <span className="flex min-w-0 flex-col">
                <span className="num font-medium">
                  <Link href={`/vendas/${v.venda_id}`} className="outline-none after:absolute after:inset-0 hover:underline focus-visible:underline">
                    Nº {v.numero}
                  </Link> <span className="font-normal text-muted-foreground">· {formatHora(v.criada_em)}</span>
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

/**
 * Caixa esquecido aberto desde um dia anterior. Dono e gerente veem todos
 * (quem cobra o fechamento); o operador vê o próprio.
 */
function AvisoCaixasAntigos({ hoje }: { hoje: PainelHoje }) {
  const antigos = hoje.caixas_hoje.filter((c) => c.dia_anterior);
  if (!antigos.length) return null;
  const meu = hoje.escopo === "meu";
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-warning/40 bg-warning-soft p-4">
      <TriangleAlertIcon className="mt-0.5 size-5 shrink-0 text-warning" />
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
        <p className="font-medium">
          {meu ? "Seu caixa está aberto desde um dia anterior" : antigos.length === 1 ? "Há um caixa aberto desde um dia anterior" : `Há ${antigos.length} caixas abertos desde dias anteriores`}
        </p>
        <ul className="flex flex-col gap-0.5 text-muted-foreground">
          {antigos.map((c) => (
            <li key={c.caixa_id} className="num">
              {meu ? "Caixa" : c.operador + " · caixa"} nº {c.numero}, aberto desde {formatDiaHora(c.aberto_em)} · {formatBRL(c.total)} desde a abertura
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">
          {meu ? "Feche o caixa para conferir o dinheiro e começar o dia certo." : "Peça para fechar o caixa e conferir o dinheiro. As vendas de hoje continuam contando no painel."}
        </p>
      </div>
      {meu && (
        <Button asChild size="sm" variant="outline" className="shrink-0">
          <Link href="/caixa">Fechar caixa</Link>
        </Button>
      )}
    </div>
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
