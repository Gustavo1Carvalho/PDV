import type { Metadata } from "next";
import { Suspense } from "react";
import { MessageCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { SeloSituacao, SituacaoMensalidade } from "@/features/assinatura/components/selo";
import { getMinhaAssinatura, type Mensalidade, type MinhaAssinatura } from "@/features/assinatura/queries";
import { linkWhatsapp, type Situacao } from "@/features/assinatura/situacao";
import { exigirLoja, temPapel } from "@/lib/auth";
import { diaSP, formatDia, formatInteiro } from "@/lib/format";
import { formatBRL } from "@/lib/money";

export const metadata: Metadata = { title: "Minha assinatura" };

export default function AssinaturaPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Suspense fallback={<Carregando />}>
        <Conteudo />
      </Suspense>
    </div>
  );
}

async function Conteudo() {
  const { loja } = await exigirLoja();
  if (!temPapel(loja.papel, "gerente")) {
    return (
      <>
        <PageHeader title="Minha assinatura" className="mb-0" />
        <EmptyState illustration="cupom" title="Só o dono ou o gerente vê a assinatura" description="Fale com o dono da loja." />
      </>
    );
  }
  const a = await getMinhaAssinatura(loja.id);
  const hoje = diaSP();

  return (
    <>
      <PageHeader title="Minha assinatura" description={`${loja.nome} no Balcão PDV`} className="mb-0" />
      {!a.assinatura ? (
        <section className="rounded-2xl border bg-card p-5 text-sm shadow-card">
          <p className="font-medium">{a.situacao.status === "demo" ? "Loja de demonstração" : "Sem mensalidade"}</p>
          <p className="text-muted-foreground">
            {a.situacao.status === "demo" ? "Esta loja é só para mostrar o sistema: não tem cobrança." : "Esta loja não tem mensalidade cadastrada no Balcão PDV."}
          </p>
        </section>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <Situacao s={a.situacao} />
            <Plano a={a} />
          </div>
          <Pagar a={a} loja={loja.nome} />
          <Mensalidades lista={a.mensalidades} hoje={hoje} />
        </>
      )}
    </>
  );
}

function Situacao({ s }: { s: Situacao }) {
  const linhas: string[] = [];
  if (s.status === "em_dia" && s.vencimento && s.valor != null) linhas.push(`Próxima mensalidade: ${formatDia(s.vencimento)} · ${formatBRL(s.valor)}`);
  if (s.status === "vencida")
    linhas.push(
      `Vencida há ${s.dias_atraso} ${s.dias_atraso === 1 ? "dia" : "dias"}. O sistema será bloqueado em ${s.dias_para_bloqueio} ${s.dias_para_bloqueio === 1 ? "dia" : "dias"}.`,
    );
  if (s.status === "bloqueada" && s.motivo === "atraso") linhas.push("Bloqueada por mensalidade em atraso. Assim que for paga, o sistema volta a funcionar.");
  if (s.status === "bloqueada" && s.motivo === "manual") linhas.push("Bloqueada pelo Balcão PDV. Fale com a gente para liberar.");
  if (s.status === "aguardando") linhas.push("A loja é liberada assim que a primeira mensalidade for paga.");
  if (s.status === "cortesia") linhas.push(s.ate ? `Sem cobrança até ${formatDia(s.ate)}.` : "Sem cobrança.");
  if (s.status === "liberada") linhas.push(s.ate ? `Liberada pelo Balcão PDV até ${formatDia(s.ate)}.` : "Liberada pelo Balcão PDV.");
  // Tudo pago: a próxima mensalidade prevista, mesmo antes de a cobrança ser gerada.
  if (s.proxima) linhas.push(`Próxima mensalidade: ${formatDia(s.proxima.vencimento)} · ${formatBRL(s.proxima.valor)}`);
  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card" aria-label="Situação">
      <h2 className="text-sm font-medium text-muted-foreground">Situação</h2>
      <SeloSituacao status={s.status} className="w-fit text-sm" />
      {linhas.map((l) => (
        <p key={l} className="text-sm text-pretty">
          {l}
        </p>
      ))}
    </section>
  );
}

function limites(max: number | null, um: string, varios: string) {
  return max == null ? `${varios} sem limite` : max === 1 ? `1 ${um}` : `até ${formatInteiro(max)} ${varios}`;
}

function Plano({ a }: { a: MinhaAssinatura }) {
  const p = a.assinatura!;
  // A 1ª mensalidade vence no cadastro (ou no fim da cortesia), que pode não ser o dia de sempre.
  const primeira = a.mensalidades.filter((m) => m.status !== "cancelada").toSorted((x, y) => x.vencimento.localeCompare(y.vencimento))[0];
  const primeiraForaDoDia = primeira?.status === "aberta" && Number(primeira.vencimento.slice(8, 10)) !== p.dia_vencimento;
  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card" aria-label="Plano">
      <h2 className="text-sm font-medium text-muted-foreground">Plano</h2>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-lg font-semibold">{p.plano}</span>
        <span className="num text-sm">
          {formatBRL(p.valor)} / {p.ciclo === "anual" ? "ano" : "mês"}
        </span>
      </p>
      {p.descricao && <p className="text-sm text-pretty text-muted-foreground">{p.descricao}</p>}
      <ul className="flex flex-col gap-0.5 text-sm">
        {primeiraForaDoDia ? (
          <>
            <li>
              1ª mensalidade: vence {a.situacao.status === "aguardando" ? "no cadastro, em" : "em"} {formatDia(primeira.vencimento)}.
            </li>
            <li>As próximas: todo dia {p.dia_vencimento}.</li>
          </>
        ) : (
          <li>Vence todo dia {p.dia_vencimento}</li>
        )}
        <li>
          {limites(p.max_caixas, "caixa aberto por vez", "caixas abertos por vez")} · {limites(p.max_usuarios, "usuário", "usuários")}
        </li>
        {p.desconto > 0 && (
          <li>
            Desconto de {formatBRL(p.desconto)}
            {p.desconto_meses ? ` nas próximas ${p.desconto_meses === 1 ? "mensalidade" : `${p.desconto_meses} mensalidades`}` : " em todas as mensalidades"}
          </li>
        )}
        {p.plano_proximo && (
          <li className="text-muted-foreground">
            A partir da próxima mensalidade: plano {p.plano_proximo.nome}, {formatBRL(p.plano_proximo.valor)}
          </li>
        )}
      </ul>
    </section>
  );
}

/**
 * Pagamento: nesta etapa, pelo WhatsApp do Balcão PDV. Na etapa 4D entram Pix
 * com QR Code, boleto e cartão direto aqui (Asaas), com o comprovante.
 */
function Pagar({ a, loja }: { a: MinhaAssinatura; loja: string }) {
  const abertas = a.mensalidades.filter((m) => m.status === "aberta").sort((x, y) => x.vencimento.localeCompare(y.vencimento));
  if (!abertas.length) return null;
  const m = abertas[0];
  const zap = linkWhatsapp(a.whatsapp, `Olá! Quero pagar a mensalidade da ${loja} no Balcão PDV: ${formatBRL(m.valor)}, vencimento ${formatDia(m.vencimento)}.`);
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5 shadow-card" aria-label="Pagar">
      <div className="flex flex-col gap-0.5">
        <h2 className="font-medium">
          Mensalidade em aberto: <span className="num">{formatBRL(m.valor)}</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          Vencimento {formatDia(m.vencimento)}
          {abertas.length > 1 && ` · mais ${abertas.length - 1} em aberto`}. Fale com o Balcão PDV para pagar por Pix, boleto ou cartão.
        </p>
      </div>
      {zap ? (
        <Button asChild>
          <a href={zap} target="_blank" rel="noopener noreferrer">
            <MessageCircleIcon /> Pagar pelo WhatsApp
          </a>
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">O contato para pagamento aparece aqui em breve.</p>
      )}
    </section>
  );
}

function Mensalidades({ lista, hoje }: { lista: Mensalidade[]; hoje: string }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card">
      <h2 className="text-sm font-medium">Mensalidades</h2>
      {!lista.length ? (
        <p className="py-2 text-sm text-muted-foreground">Nenhuma mensalidade ainda.</p>
      ) : (
        <table className="w-full text-sm">
          <caption className="sr-only">Mensalidades da loja</caption>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-1.5 font-medium">
                Vencimento
              </th>
              <th scope="col" className="hidden py-1.5 font-medium sm:table-cell">
                Plano
              </th>
              <th scope="col" className="py-1.5 text-right font-medium">
                Valor
              </th>
              <th scope="col" className="py-1.5 text-right font-medium">
                Situação
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {lista.map((m) => (
              <tr key={m.id}>
                <th scope="row" className="num py-2 text-left font-normal">
                  {formatDia(m.vencimento)}
                </th>
                <td className="hidden py-2 text-muted-foreground sm:table-cell">
                  {m.plano} · {m.ciclo === "anual" ? "anual" : "mensal"}
                </td>
                <td className="num py-2 text-right">
                  {formatBRL(m.valor)}
                  {m.desconto > 0 && <span className="block text-xs text-muted-foreground">desconto {formatBRL(m.desconto)}</span>}
                </td>
                <td className="py-2 text-right">
                  <SituacaoMensalidade m={m} hoje={hoje} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Carregando() {
  return (
    <>
      <Skeleton className="h-9 w-64" />
      <div className="grid gap-3 md:grid-cols-2">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
      <Skeleton className="h-60 rounded-2xl" />
    </>
  );
}
