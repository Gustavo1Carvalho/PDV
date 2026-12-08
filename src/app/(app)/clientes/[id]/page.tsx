import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeftIcon, NotebookPenIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/shared/stat-card";
import { DIAS_ATRASO_FIADO } from "@/features/clientes/cobranca";
import { EditarCliente } from "@/features/clientes/components/cliente-form";
import { CobrarWhatsapp } from "@/features/clientes/components/cobrar";
import { Estornar } from "@/features/clientes/components/estornar";
import { Receber } from "@/features/clientes/components/receber";
import type { LancamentoExtrato } from "@/features/clientes/extrato";
import { getCaixasAbertos, getChavePix, getCliente, getExtrato, getFiadoCliente, getMeuCaixaAberto } from "@/features/clientes/queries";
import { exigirLoja, temPapel } from "@/lib/auth";
import { formatarDocumento, formatarTelefone } from "@/lib/br";
import { formatDia, formatDiaHora } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME } from "@/lib/pagamentos";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Cliente" };

export default function ClientePage({ params }: PageProps<"/clientes/[id]">) {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <Suspense fallback={<Carregando />}>
        <Conta params={params} />
      </Suspense>
    </div>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conta({ params }: Pick<PageProps<"/clientes/[id]">, "params">) {
  const [{ loja, usuario }, { id }] = await Promise.all([exigirLoja(), params]);
  if (!UUID.test(id)) notFound();
  const gerente = temPapel(loja.papel, "gerente");
  const cliente = await getCliente(id, loja.id);
  if (!cliente) notFound();
  const [extrato, meuCaixa, abertos, fiado, chavePix] = await Promise.all([
    getExtrato(id),
    getMeuCaixaAberto(loja.id, usuario.id),
    getCaixasAbertos(loja.id),
    getFiadoCliente(id),
    getChavePix(loja.id),
  ]);
  const atrasado = extrato.saldo > 0 && (fiado.diasSemPagar ?? 0) >= DIAS_ATRASO_FIADO;

  // Estorno: só com o caixa do recebimento ainda aberto; operador, só do próprio caixa.
  const estornavel = (l: LancamentoExtrato) =>
    l.tipo === "recebimento" && !l.anulado && abertos.some((c) => c.numero === l.caixaNumero && (gerente || c.operadorId === usuario.id));
  const acimaDoLimite = cliente.limite != null && extrato.saldo > cliente.limite;

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href="/clientes" className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:underline">
          <ArrowLeftIcon className="size-4" /> Clientes
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight">
              {cliente.nome}
              {!cliente.ativo && <Badge variant="outline">Inativo</Badge>}
            </h1>
            <p className="num text-sm text-muted-foreground">
              {[cliente.documento && formatarDocumento(cliente.documento), cliente.telefone && formatarTelefone(cliente.telefone), cliente.endereco]
                .filter(Boolean)
                .join(" · ") || "Sem documento, telefone ou endereço"}
            </p>
            {cliente.observacoes && <p className="text-sm text-muted-foreground">Obs.: {cliente.observacoes}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <EditarCliente cliente={cliente} gerente={gerente} />
            <CobrarWhatsapp cliente={{ nome: cliente.nome, telefone: cliente.telefone, saldo: extrato.saldo }} loja={loja.nome} chavePix={chavePix} />
            <Receber cliente={{ id: cliente.id, nome: cliente.nome }} saldo={extrato.saldo} meuCaixa={meuCaixa} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={extrato.saldo < 0 ? "Crédito do cliente" : "Em aberto"}
          value={formatBRL(Math.abs(extrato.saldo))}
          hint={
            extrato.saldo === 0 ? (
              <span>conta em dia</span>
            ) : extrato.saldo > 0 ? (
              <span className="flex flex-col">
                {fiado.diasSemPagar != null && fiado.semPagarDesde && (
                  <span className={cn(atrasado && "w-fit rounded-md bg-warning-soft px-1.5 font-medium text-warning")}>
                    {fiado.diasSemPagar === 0 ? "sem pagar desde hoje" : `${fiado.diasSemPagar} ${fiado.diasSemPagar === 1 ? "dia" : "dias"} sem pagar (desde ${formatDia(fiado.semPagarDesde)})`}
                  </span>
                )}
                {acimaDoLimite && <span className="font-medium text-warning">acima do limite</span>}
              </span>
            ) : undefined
          }
          className="col-span-2 lg:col-span-1"
        />
        <StatCard
          label="Limite"
          value={cliente.limite == null ? "Sem limite" : formatBRL(cliente.limite)}
          hint={cliente.limite != null && cliente.limite > 0 ? <span>disponível {formatBRL(Math.max(0, cliente.limite - extrato.saldo))}</span> : undefined}
        />
        <StatCard label="Comprado a prazo" value={formatBRL(extrato.comprado)} hint={<span>desde o cadastro</span>} />
        <StatCard label="Pago" value={formatBRL(extrato.pago)} />
      </div>

      <section className="flex flex-col rounded-2xl border bg-card shadow-card" aria-labelledby="titulo-extrato">
        <div className="flex items-baseline justify-between gap-3 border-b px-5 py-3">
          <h2 id="titulo-extrato" className="font-medium">
            Extrato
          </h2>
          <span className="text-xs text-muted-foreground">compras a prazo e pagamentos, do mais novo ao mais antigo</span>
        </div>
        {extrato.linhas.length ? (
          <ul className="flex flex-col divide-y text-sm" aria-label="Extrato">
            {extrato.linhas.map((l) => (
              <li key={`${l.tipo}-${l.id}`} className={cn("flex items-start justify-between gap-3 px-5 py-3", l.anulado && "text-muted-foreground")}>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">
                    {l.tipo === "venda" ? (
                      <Link href={`/vendas/${l.id}`} className="underline-offset-4 hover:underline">
                        Compra · venda nº {l.numero}
                      </Link>
                    ) : (
                      <>
                        Pagamento · {FORMA_NOME[l.forma!]} · nº {l.numero}
                      </>
                    )}
                    {l.anulado && (
                      <Badge variant="outline" className="ml-2 border-negative/40 text-negative">
                        {l.tipo === "venda" ? "Cancelada" : "Estornado"}
                      </Badge>
                    )}
                  </span>
                  <span className="num text-xs text-muted-foreground">
                    {formatDiaHora(l.data)} · {l.por}
                    {l.caixaNumero != null && ` · caixa nº ${l.caixaNumero}`}
                    {l.tipo === "venda" && l.total !== l.valor && ` · venda de ${formatBRL(l.total)}`}
                  </span>
                  {l.anulado && (
                    <span className="text-xs text-muted-foreground">
                      {l.tipo === "venda" ? "Cancelada" : "Estornado"} por {l.anuladoPor} em {formatDiaHora(l.anuladoEm!)} · {l.motivo} · não conta
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  {/* sinal em relação à dívida, sem cor: pagamento não é coisa ruim */}
                  <span className={cn("num font-medium whitespace-nowrap", l.anulado && "line-through decoration-1")}>
                    {formatBRL(l.tipo === "venda" ? l.valor : -l.valor, { sign: "always" })}
                  </span>
                  <span className="num text-xs text-muted-foreground">saldo {formatBRL(l.saldoDepois)}</span>
                  {estornavel(l) && <Estornar recebimento={{ id: l.id, numero: l.numero, valor: l.valor, forma: l.forma!, caixaNumero: l.caixaNumero! }} />}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <NotebookPenIcon className="size-7 text-muted-foreground" />
            <p className="font-medium">Nenhuma compra a prazo ainda</p>
            <p className="text-sm text-muted-foreground">Na tela de venda, escolha o cliente e a forma “A prazo”.</p>
          </div>
        )}
      </section>
    </>
  );
}

function Carregando() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-9 w-64" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-2xl" />
    </div>
  );
}
