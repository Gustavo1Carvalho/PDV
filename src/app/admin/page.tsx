import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PlusIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { CarregandoAdmin } from "@/features/admin/components/carregando";
import { AlertasAsaas } from "@/features/admin/components/asaas";
import { getAsaasAdmin, getPainel, type LojaPainel } from "@/features/admin/queries";
import { SeloSituacao } from "@/features/assinatura/components/selo";
import { formatarTelefone } from "@/lib/br";
import { capitalizar, formatDia, formatInteiro, formatMes } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { SEGMENTO_INFO } from "@/lib/segmentos";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Lojas" };

const FILTROS = {
  todas: { nome: "Todas", teste: () => true },
  inadimplentes: { nome: "Inadimplentes", teste: (l: LojaPainel) => l.situacao.status === "vencida" || (l.situacao.status === "bloqueada" && l.situacao.motivo === "atraso") },
  aguardando: { nome: "Aguardando 1º pagamento", teste: (l: LojaPainel) => l.situacao.status === "aguardando" },
  cortesia: { nome: "Cortesia", teste: (l: LojaPainel) => l.situacao.status === "cortesia" },
  bloqueadas: { nome: "Bloqueadas", teste: (l: LojaPainel) => l.situacao.status === "bloqueada" },
  em_dia: { nome: "Em dia", teste: (l: LojaPainel) => l.situacao.status === "em_dia" || l.situacao.status === "liberada" },
} as const;
type Filtro = keyof typeof FILTROS;

/** Lojas que pagam ou deveriam pagar (fora demo e lojas antigas sem cobrança). */
const cobradas = (l: LojaPainel) => l.situacao.status !== "demo" && l.situacao.status !== "sem_cobranca";

export default function AdminPage(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<CarregandoAdmin />}>
      <Lojas {...props} />
    </Suspense>
  );
}

async function Lojas({ searchParams }: PageProps<"/admin">) {
  const [p, params, { alertas }] = await Promise.all([getPainel(), searchParams, getAsaasAdmin()]);
  const filtro: Filtro = typeof params.filtro === "string" && params.filtro in FILTROS ? (params.filtro as Filtro) : "todas";
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const base = p.lojas.filter((l) => filtro === "todas" || cobradas(l));
  const lojas = base.filter(FILTROS[filtro].teste).filter((l) => !q || `${l.nome} ${l.dono_nome ?? ""}`.toLocaleLowerCase("pt-BR").includes(q.toLocaleLowerCase("pt-BR")));
  const contagem = (f: Filtro) => p.lojas.filter((l) => (f === "todas" || cobradas(l)) && FILTROS[f].teste(l)).length;

  const recebidoMes = p.recebido_meses.at(-1)?.total ?? 0;
  const recebidoAnterior = p.recebido_meses.at(-2)?.total ?? 0;
  const mensal = p.por_plano.reduce((s, x) => s + x.mensal, 0);
  const pagantes = p.por_plano.reduce((s, x) => s + x.pagantes, 0);
  const inadimplentes = contagem("inadimplentes");
  const aReceber = p.lojas.filter((l) => FILTROS.inadimplentes.teste(l) || l.situacao.status === "aguardando").reduce((s, l) => s + (l.situacao.valor ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Lojas"
        description="Situação de cada loja, próxima cobrança e o que entrou no mês."
        actions={
          <Button asChild>
            <Link href="/admin/lojas/nova">
              <PlusIcon /> Cadastrar loja
            </Link>
          </Button>
        }
        className="mb-0"
      />

      <AlertasAsaas alertas={alertas} />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Resumo">
        <StatCard
          label="Recebido no mês"
          value={formatBRL(recebidoMes)}
          hint={<span>{formatMes(p.recebido_meses.at(-2)?.mes ?? "", { comAno: false })}: {formatBRL(recebidoAnterior)}</span>}
        />
        <StatCard label="Receita mensal" value={formatBRL(mensal)} hint={<span>lojas pagantes, por mês</span>} />
        <StatCard label="Lojas pagantes" value={formatInteiro(pagantes)} hint={<span>em dia, vencidas ou liberadas</span>} />
        <StatCard
          label="Inadimplentes"
          value={formatInteiro(inadimplentes)}
          hint={aReceber > 0 && <span>{formatBRL(aReceber)} a receber (com as que esperam o 1º pagamento)</span>}
        />
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card">
          <h2 className="text-sm font-medium">Por plano</h2>
          <table className="w-full text-sm">
            <caption className="sr-only">Lojas e receita por plano</caption>
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-1.5 font-medium">
                  Plano
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Lojas
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Pagantes
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Rende por mês
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {p.por_plano.map((x) => (
                <tr key={x.plano_id}>
                  <th scope="row" className="py-2 text-left font-normal">
                    {x.nome}
                    {!x.ativo && <span className="ml-1.5 text-xs text-muted-foreground">(desativado)</span>}
                  </th>
                  <td className="num py-2 text-right">{formatInteiro(x.lojas)}</td>
                  <td className="num py-2 text-right">{formatInteiro(x.pagantes)}</td>
                  <td className="num py-2 text-right font-medium">{formatBRL(x.mensal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <RecebidoPorMes meses={p.recebido_meses} />
      </div>

      <section className="flex flex-col gap-3" aria-label="Lista de lojas">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Filtrar lojas" className="flex flex-wrap gap-1.5">
            {(Object.keys(FILTROS) as Filtro[]).map((f) => (
              <Link
                key={f}
                href={{ pathname: "/admin", query: { ...(f !== "todas" && { filtro: f }), ...(q && { q }) } }}
                aria-current={f === filtro ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
                  f === filtro && "border-foreground/20 bg-secondary text-foreground",
                )}
              >
                {FILTROS[f].nome}
                <span className="num">{contagem(f)}</span>
              </Link>
            ))}
          </nav>
          <form method="get" className="relative w-full sm:w-64" role="search">
            {filtro !== "todas" && <input type="hidden" name="filtro" value={filtro} />}
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input name="q" defaultValue={q} placeholder="Buscar loja ou dono" aria-label="Buscar loja ou dono" className="pl-8" />
          </form>
        </div>

        {lojas.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhuma loja aqui.</p>
        ) : (
          <div className="relative overflow-x-auto rounded-2xl border bg-card shadow-card">
            <table className="w-full min-w-[720px] text-sm">
              <caption className="sr-only">Lojas</caption>
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Loja
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Plano
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Situação
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Próxima cobrança
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    Recebido no mês
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {lojas.map((l) => (
                  <LinhaLoja key={l.id} l={l} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function detalheSituacao(l: LojaPainel): string | null {
  const s = l.situacao;
  if (s.status === "vencida") return `${s.dias_atraso} ${s.dias_atraso === 1 ? "dia" : "dias"} de atraso · bloqueia em ${s.dias_para_bloqueio}`;
  if (s.status === "bloqueada") return s.motivo === "atraso" ? `${s.dias_atraso} dias de atraso` : "pelo administrador";
  if ((s.status === "cortesia" || s.status === "liberada") && s.ate) return `até ${formatDia(s.ate)}`;
  if (s.status === "liberada") return "sem prazo";
  return null;
}

function LinhaLoja({ l }: { l: LojaPainel }) {
  const det = detalheSituacao(l);
  return (
    <tr className="align-top">
      <th scope="row" className="px-4 py-3 text-left font-normal">
        <Link href={`/admin/lojas/${l.id}`} className="font-medium underline-offset-4 hover:underline">
          {l.nome}
        </Link>
        <span className="block text-xs text-muted-foreground">
          {SEGMENTO_INFO[l.segmento].nome}
          {l.dono_nome && ` · ${l.dono_nome}`}
          {l.dono_whatsapp && ` · ${formatarTelefone(l.dono_whatsapp)}`}
        </span>
      </th>
      <td className="px-4 py-3">
        {l.plano ?? <span className="text-muted-foreground">—</span>}
        {l.mensal != null && <span className="num block text-xs text-muted-foreground">{formatBRL(l.mensal)}/mês</span>}
      </td>
      <td className="px-4 py-3">
        <SeloSituacao status={l.situacao.status} />
        {det && <span className="block pt-1 text-xs text-muted-foreground">{det}</span>}
      </td>
      <td className="num px-4 py-3">
        {l.proxima ? (
          <>
            {formatDia(l.proxima.vencimento)}
            <span className="block text-xs text-muted-foreground">
              {formatBRL(l.proxima.valor)}
              {l.proxima.prevista && " · prevista"}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="num px-4 py-3 text-right">{l.recebido_mes > 0 ? formatBRL(l.recebido_mes) : <span className="text-muted-foreground">—</span>}</td>
    </tr>
  );
}

function RecebidoPorMes({ meses }: { meses: { mes: string; total: number }[] }) {
  const maior = Math.max(1, ...meses.map((m) => m.total));
  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card">
      <h2 className="text-sm font-medium">Recebido por mês</h2>
      <ul className="flex flex-col gap-2.5 pt-1 text-sm" aria-label="Recebido nos últimos 6 meses">
        {meses.map((m) => (
          <li key={m.mes} className="grid grid-cols-[5.5rem_1fr_7rem] items-center gap-3">
            <span className="text-muted-foreground">{capitalizar(formatMes(m.mes, { comAno: false }))}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span className="block h-full rounded-full bg-foreground/25" style={{ width: `${(m.total / maior) * 100}%` }} />
            </span>
            <span className="num text-right font-medium">{formatBRL(m.total)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
