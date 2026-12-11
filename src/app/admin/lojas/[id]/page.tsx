import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { CarregandoAdmin } from "@/features/admin/components/carregando";
import { BotaoAcao, BotaoNovoLink, type ContextoAcao } from "@/features/admin/components/acoes-loja";
import { getLojaAdmin, getPlanosAdmin, type HistoricoItem, type LojaAdmin } from "@/features/admin/queries";
import { AlertasAsaas } from "@/features/admin/components/asaas";
import { SeloSituacao, SituacaoMensalidade } from "@/features/assinatura/components/selo";
import { formatarDocumento, formatarTelefone } from "@/lib/br";
import { diaSP, formatData, formatDataHora, formatDia, formatInteiro } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { SEGMENTO_INFO } from "@/lib/segmentos";

export const metadata: Metadata = { title: "Loja" };

export default function LojaAdminPage(props: PageProps<"/admin/lojas/[id]">) {
  return (
    <Suspense fallback={<CarregandoAdmin />}>
      <Loja {...props} />
    </Suspense>
  );
}

async function Loja({ params }: PageProps<"/admin/lojas/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [d, { planos }] = await Promise.all([getLojaAdmin(id), getPlanosAdmin()]);
  if (!d) notFound();
  const hoje = diaSP();
  const a = d.assinatura;
  const ctx: ContextoAcao | null = a && {
    lojaId: d.loja.id,
    valorAtual: a.valor,
    ciclo: a.ciclo,
    diaVencimento: a.dia_vencimento,
    dono: a.dono,
    planos: planos.filter((p) => p.ativo && (p.segmentos.length === 0 || p.segmentos.includes(d.loja.segmento))),
    planoAtualId: a.plano_id,
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" /> Lojas
        </Link>
        <PageHeader
          title={d.loja.nome}
          description={
            <>
              {SEGMENTO_INFO[d.loja.segmento].nome} · cadastrada em {formatData(d.loja.criada_em)}
              {d.loja.cnpj && ` · CNPJ ${formatarDocumento(d.loja.cnpj)}`}
              {d.loja.telefone && ` · ${formatarTelefone(d.loja.telefone)}`}
            </>
          }
          actions={<SeloSituacao status={d.situacao.status} className="text-sm" />}
          className="mb-0"
        />
      </div>

      {!a || !ctx ? (
        <p className="rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
          {d.loja.demo ? "Loja de demonstração: sempre liberada, sem cobrança." : "Loja antiga, sem assinatura: funciona sem cobrança."}
        </p>
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-3">
            <Situacao d={d} ctx={ctx} />
            <Assinatura d={d} ctx={ctx} />
            <Dono d={d} ctx={ctx} />
          </div>
          <AlertasAsaas alertas={d.alertas} mostrarLoja={false} />
          <Mensalidades d={d} ctx={ctx} hoje={hoje} />
        </>
      )}
      <Historico itens={d.historico} />
    </>
  );
}

function Cartao({ titulo, children, rodape }: { titulo: string; children: React.ReactNode; rodape?: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card" aria-label={titulo}>
      <h2 className="text-sm font-medium text-muted-foreground">{titulo}</h2>
      <div className="flex flex-1 flex-col gap-1.5 text-sm">{children}</div>
      {rodape && <div className="flex flex-wrap gap-2 border-t pt-3">{rodape}</div>}
    </section>
  );
}

function Situacao({ d, ctx }: { d: LojaAdmin; ctx: ContextoAcao }) {
  const s = d.situacao;
  const a = d.assinatura!;
  return (
    <Cartao
      titulo="Situação"
      rodape={
        <>
          {s.status !== "liberada" && s.status !== "cortesia" && <BotaoAcao acao="liberar" ctx={ctx} />}
          {a.liberada && <BotaoAcao acao="regras_normais" ctx={ctx} />}
          {!a.bloqueada && <BotaoAcao acao="bloquear" ctx={ctx} variante="ghost" />}
          {a.cortesia_ate && s.status === "cortesia" ? <BotaoAcao acao="encerrar_cortesia" ctx={ctx} /> : <BotaoAcao acao="cortesia" ctx={ctx} rotulo="Cortesia" />}
        </>
      }
    >
      <SeloSituacao status={s.status} className="w-fit" />
      {s.status === "vencida" && (
        <p>
          {s.dias_atraso} {s.dias_atraso === 1 ? "dia" : "dias"} de atraso. Bloqueia em {s.dias_para_bloqueio} {s.dias_para_bloqueio === 1 ? "dia" : "dias"}.
        </p>
      )}
      {s.status === "bloqueada" && <p>{s.motivo === "atraso" ? `Bloqueada por atraso (${s.dias_atraso} dias).` : "Bloqueada pelo administrador."}</p>}
      {s.status === "aguardando" && <p>Travada até pagar a primeira mensalidade.</p>}
      {s.status === "cortesia" && s.ate && <p>Cortesia até {formatDia(s.ate)}.</p>}
      {s.status === "liberada" && <p>{s.ate ? `Liberada até ${formatDia(s.ate)}.` : "Liberada sem prazo."}</p>}
      {s.vencimento && s.valor != null && (
        <p className="text-muted-foreground">
          Em aberto: {formatBRL(s.valor)}, vencimento {formatDia(s.vencimento)}
        </p>
      )}
      {s.proxima && (
        <p className="text-muted-foreground">
          Próxima mensalidade: {formatDia(s.proxima.vencimento)} · {formatBRL(s.proxima.valor)}
        </p>
      )}
    </Cartao>
  );
}

const limite = (uso: number, max: number | null) => (max == null ? `${formatInteiro(uso)} (sem limite)` : `${formatInteiro(uso)} de ${formatInteiro(max)}`);

function Assinatura({ d, ctx }: { d: LojaAdmin; ctx: ContextoAcao }) {
  const a = d.assinatura!;
  return (
    <Cartao
      titulo="Assinatura"
      rodape={
        <>
          {a.plano_proximo ? <BotaoAcao acao="cancelar_troca_plano" ctx={ctx} /> : <BotaoAcao acao="trocar_plano" ctx={ctx} />}
          <BotaoAcao acao="mudar_valor" ctx={ctx} />
          {a.valor_personalizado && <BotaoAcao acao="valor_do_plano" ctx={ctx} />}
          <BotaoAcao acao="desconto" ctx={ctx} />
          <BotaoAcao acao="vencimento" ctx={ctx} rotulo="Vencimento" />
        </>
      }
    >
      <p>
        <span className="font-medium">{a.plano}</span> ·{" "}
        <span className="num">
          {formatBRL(a.valor)}/{a.ciclo === "anual" ? "ano" : "mês"}
        </span>
        {a.valor_personalizado && a.valor_do_plano != null && <span className="text-muted-foreground"> (valor só desta loja; plano: {formatBRL(a.valor_do_plano)})</span>}
      </p>
      {a.desconto > 0 && (
        <p>
          Desconto de {formatBRL(a.desconto)} {a.desconto_meses ? `nas próximas ${a.desconto_meses} mensalidades` : "em todas as mensalidades"}
        </p>
      )}
      {a.plano_proximo && (
        <p className="text-warning">
          Na próxima mensalidade: {a.plano_proximo.nome}, {formatBRL(a.plano_proximo.valor)}
        </p>
      )}
      <p>Vence todo dia {a.dia_vencimento}</p>
      <p className="text-muted-foreground">
        Caixas abertos: {limite(d.uso.caixas_abertos, a.max_caixas)} · Usuários: {limite(d.uso.usuarios, a.max_usuarios)}
      </p>
    </Cartao>
  );
}

function Dono({ d, ctx }: { d: LojaAdmin; ctx: ContextoAcao }) {
  const o = d.assinatura!.dono;
  return (
    <Cartao
      titulo="Dono"
      rodape={
        <>
          <BotaoNovoLink lojaId={d.loja.id} dono={o.nome.split(" ")[0]} rotulo={d.dono_entrou ? "Novo link de acesso" : "Gerar novo link"} />
          <BotaoAcao acao="dono" ctx={ctx} rotulo="Editar dados" variante="ghost" />
        </>
      }
    >
      <p className="font-medium">{o.nome}</p>
      <p>{o.email}</p>
      <p>
        <a href={`https://wa.me/55${o.whatsapp}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
          {formatarTelefone(o.whatsapp)}
        </a>{" "}
        · {formatarDocumento(o.documento)}
      </p>
      <p className="text-muted-foreground">
        {d.dono_entrou
          ? "Já entrou no sistema."
          : d.link_dono
            ? `Ainda não entrou. Link enviado em ${formatData(d.link_dono.criado_em)}, vale até ${formatData(d.link_dono.expira_em)}.`
            : "Ainda não entrou e não há link válido: gere um novo."}
      </p>
    </Cartao>
  );
}

function Mensalidades({ d, ctx, hoje }: { d: LojaAdmin; ctx: ContextoAcao; hoje: string }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card">
      <h2 className="text-sm font-medium">Mensalidades</h2>
      {!d.mensalidades.length ? (
        <p className="py-2 text-sm text-muted-foreground">Nenhuma mensalidade ainda{d.situacao.status === "cortesia" ? " (cortesia)" : ""}.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <caption className="sr-only">Mensalidades da loja</caption>
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-1.5 font-medium">
                  Vencimento
                </th>
                <th scope="col" className="py-1.5 font-medium">
                  Plano
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Valor
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Situação
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {d.mensalidades.map((m) => (
                <tr key={m.id} className="align-top">
                  <th scope="row" className="num py-2 text-left font-normal">
                    {formatDia(m.vencimento)}
                  </th>
                  <td className="py-2 text-muted-foreground">
                    {m.plano} · {m.ciclo}
                    {m.observacao && <span className="block text-xs">{m.observacao}</span>}
                    {m.status === "aberta" && m.link_pagamento && (
                      <a href={m.link_pagamento} target="_blank" rel="noopener noreferrer" className="block text-xs underline underline-offset-4">
                        Cobrança no Asaas
                      </a>
                    )}
                  </td>
                  <td className="num py-2 text-right">
                    {formatBRL(m.valor)}
                    {m.desconto > 0 && <span className="block text-xs text-muted-foreground">desconto {formatBRL(m.desconto)}</span>}
                    {m.valor_pago != null && m.valor_pago !== m.valor && (
                      <span className="block text-xs text-muted-foreground">pago {formatBRL(m.valor_pago)} (com multa e juros)</span>
                    )}
                  </td>
                  <td className="py-2 text-right">
                    <SituacaoMensalidade m={m} hoje={hoje} />
                  </td>
                  <td className="py-2 text-right">
                    {m.status === "aberta" && (
                      <span className="flex justify-end gap-1">
                        <BotaoAcao acao="registrar_pagamento" ctx={ctx} mensalidadeId={m.id} rotulo="Registrar pagamento" />
                        <BotaoAcao acao="cancelar_mensalidade" ctx={ctx} mensalidadeId={m.id} rotulo="Cancelar" variante="ghost" />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const ACAO_NOME: Record<string, string> = {
  cadastro: "Loja cadastrada",
  dono_entrou: "Dono entrou no sistema",
  novo_link_dono: "Novo link de acesso do dono",
  liberar: "Liberada",
  regras_normais: "Voltou às regras normais",
  bloquear: "Bloqueada",
  cortesia: "Cortesia",
  encerrar_cortesia: "Cortesia encerrada",
  mudar_valor: "Valor mudado",
  valor_do_plano: "Voltou ao valor do plano",
  desconto: "Desconto",
  trocar_plano: "Troca de plano marcada",
  cancelar_troca_plano: "Troca de plano cancelada",
  troca_de_plano_aplicada: "Troca de plano aplicada",
  reajuste_do_plano: "Reajuste do plano",
  vencimento: "Dia do vencimento mudado",
  dono: "Dados do dono mudados",
  registrar_pagamento: "Pagamento registrado",
  cancelar_mensalidade: "Mensalidade cancelada",
  pagamento_asaas: "Pagamento recebido pelo Asaas",
  estorno_asaas: "Pagamento estornado no Asaas",
  contestacao_asaas: "Contestação no cartão",
  pagamento_desfeito: "Pagamento desfeito no Asaas",
};

/** Resumo legível dos detalhes de cada ação. */
function detalhe(h: HistoricoItem): string | null {
  const x = h.detalhes as Record<string, string | number | null | undefined>;
  const brl = (v: unknown) => (typeof v === "number" ? formatBRL(v) : null);
  switch (h.acao) {
    case "cadastro":
      return `${x.plano}, ${brl(x.valor)}${x.cortesia_ate ? `, cortesia até ${formatDia(String(x.cortesia_ate))}` : ""}`;
    case "liberar":
      return x.ate ? `até ${formatDia(String(x.ate))}` : "sem prazo";
    case "cortesia":
      return x.ate ? `até ${formatDia(String(x.ate))}` : null;
    case "mudar_valor":
      return `${brl(x.antes)} → ${brl(x.valor)}`;
    case "valor_do_plano":
      return `${brl(x.antes)} → ${brl(x.valor)}`;
    case "desconto":
      return Number(x.valor) > 0 ? `${brl(x.valor)}${x.meses ? ` por ${x.meses} meses` : " em todas"}` : "sem desconto";
    case "trocar_plano":
    case "troca_de_plano_aplicada":
      return `${x.de} → ${x.para}, ${brl(x.valor)}`;
    case "reajuste_do_plano":
      return `${x.plano}: ${brl(x.valor)}`;
    case "vencimento":
      return `dia ${x.antes} → dia ${x.dia}`;
    case "registrar_pagamento":
    case "cancelar_mensalidade":
    case "pagamento_asaas":
    case "estorno_asaas":
    case "contestacao_asaas":
    case "pagamento_desfeito":
      return x.vencimento ? `vencimento ${formatDia(String(x.vencimento))}, ${brl(x.valor)}${x.forma ? ` (${x.forma})` : ""}` : null;
    default:
      return null;
  }
}

function Historico({ itens }: { itens: HistoricoItem[] }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card">
      <h2 className="text-sm font-medium">Histórico</h2>
      {!itens.length ? (
        <p className="py-2 text-sm text-muted-foreground">Nada ainda.</p>
      ) : (
        <ol className="flex flex-col divide-y text-sm" aria-label="Histórico da loja">
          {itens.map((h) => {
            const det = detalhe(h);
            return (
              <li key={h.id} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2.5">
                <span className="flex min-w-0 flex-col">
                  <span>
                    <span className="font-medium">{ACAO_NOME[h.acao] ?? h.acao}</span>
                    {det && <span className="text-muted-foreground"> · {det}</span>}
                  </span>
                  {h.observacao && <span className="text-pretty">“{h.observacao}”</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatDataHora(h.em)} · {h.por}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
