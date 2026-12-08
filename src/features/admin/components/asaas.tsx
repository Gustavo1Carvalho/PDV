"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { AlertTriangleIcon, CheckIcon, Loader2Icon, RefreshCwIcon, WebhookIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/shared/form";
import { formatDataHora } from "@/lib/format";
import type { StatusAsaas } from "@/lib/asaas/servidor";
import { cn } from "@/lib/utils";
import { ligarAvisoAsaas, reprocessarAviso, resolverAlerta } from "../actions";
import type { AlertaAsaas, AvisoAsaas } from "../queries";

const AMBIENTE = { sandbox: "Sandbox (testes)", producao: "Produção", teste: "Servidor de teste" } as const;

function Linha({ ok, children }: { ok: boolean | null; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span
        className={cn("mt-1.5 size-2 shrink-0 rounded-full", ok === true && "bg-positive", ok === false && "bg-negative", ok === null && "bg-warning")}
        aria-hidden
      />
      <span>{children}</span>
    </li>
  );
}

/** Situação da integração com o Asaas (Configurações do administrador). */
export function StatusAsaasCard({ s }: { s: StatusAsaas }) {
  const [erro, setErro] = useState<string | null>(null);
  const [ligando, startLigar] = useTransition();

  if (!s.configurado) {
    return (
      <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 text-sm shadow-card" aria-label="Pagamentos (Asaas)">
        <h2 className="font-medium">Pagamentos (Asaas)</h2>
        <p className="text-muted-foreground text-pretty">
          Não configurado. Preencha ASAAS_API_KEY e ASAAS_API_URL nas variáveis do servidor. Enquanto isso, o dono paga pelo WhatsApp comercial.
        </p>
      </section>
    );
  }

  function ligar() {
    setErro(null);
    startLigar(async () => {
      const r = await ligarAvisoAsaas();
      if (!r.ok) return setErro(r.erro ?? "Não foi possível ligar o aviso automático.");
      toast.success("Aviso automático ligado no Asaas.");
    });
  }

  const avisoOk = s.aviso ? s.aviso.ligado && !s.aviso.interrompido : false;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5 text-sm shadow-card" aria-label="Pagamentos (Asaas)">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Pagamentos (Asaas)</h2>
        <Badge variant="secondary" className={s.ambiente === "producao" ? "bg-positive-soft text-positive" : "bg-warning-soft text-warning"}>
          {AMBIENTE[s.ambiente]}
        </Badge>
      </div>
      <ul className="flex flex-col gap-1.5">
        <Linha ok={s.conta === "aprovada" ? true : s.conta === "pendente" ? null : false}>
          {s.conta === "aprovada" ? "Conectado: conta aprovada." : s.conta === "pendente" ? "Conectado, mas a conta ainda não foi aprovada pelo Asaas." : `Sem conexão: ${s.erro}`}
        </Linha>
        <Linha ok={s.pixAtiva}>{s.pixAtiva ? "Chave Pix ativa (o QR Code funciona)." : "Nenhuma chave Pix ativa: cadastre uma no Asaas para o QR Code funcionar."}</Linha>
        <Linha ok={s.aviso ? avisoOk : null}>
          {!s.aviso
            ? s.publicado
              ? "Aviso automático (webhook) desligado: sem ele, o pagamento só aparece quando o dono abre a tela."
              : "Aviso automático (webhook): liga quando o sistema estiver publicado (etapa 4C). Até lá, a tela de pagamento confere sozinha."
            : s.aviso.interrompido
              ? "Aviso automático interrompido pelo Asaas (muitas falhas). Confira e ligue de novo."
              : s.aviso.ligado
                ? "Aviso automático ligado."
                : "Aviso automático cadastrado, mas desligado."}
        </Linha>
        {!s.tokenAviso && <Linha ok={false}>Falta o ASAAS_WEBHOOK_TOKEN (pelo menos 32 letras e números) nas variáveis do servidor.</Linha>}
      </ul>
      <FormAlert>{erro}</FormAlert>
      {s.publicado && !avisoOk && (
        <Button variant="outline" className="w-fit" onClick={ligar} disabled={ligando || !s.tokenAviso}>
          {ligando ? <Loader2Icon className="animate-spin" /> : <WebhookIcon />} Ligar aviso automático
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        Endereço do aviso: <span className="font-mono break-all">{s.urlAviso}</span>
      </p>
    </section>
  );
}

const RESULTADO: Record<string, string> = {
  baixada: "Mensalidade paga",
  ja_baixada: "Já estava paga",
  duplicado: "Pagamento duplicado",
  em_cancelada: "Mensalidade cancelada",
  reaberta: "Voltou para em aberto",
  desvinculada: "Cobrança apagada",
  sem_mensalidade: "Sem mensalidade",
  ignorado: "Nada a fazer",
};

/** Últimos avisos (webhook) recebidos do Asaas, com "Reprocessar" para os que deram erro. */
export function AvisosAsaas({ eventos }: { eventos: AvisoAsaas[] }) {
  const [rodando, setRodando] = useState<string | null>(null);
  const [, start] = useTransition();

  function reprocessar(id: string) {
    setRodando(id);
    start(async () => {
      const r = await reprocessarAviso(id);
      setRodando(null);
      if (!r.ok) return void toast.error(r.erro ?? "Não foi possível reprocessar.");
      toast.success(`Reprocessado: ${RESULTADO[r.resultado] ?? r.resultado}.`);
    });
  }

  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card" aria-label="Avisos do Asaas">
      <h2 className="text-sm font-medium">Avisos do Asaas</h2>
      {!eventos.length ? (
        <p className="py-2 text-sm text-muted-foreground">Nenhum aviso recebido ainda.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <caption className="sr-only">Últimos avisos recebidos do Asaas</caption>
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-1.5 font-medium">Recebido</th>
                <th scope="col" className="py-1.5 font-medium">Aviso</th>
                <th scope="col" className="py-1.5 font-medium">Loja</th>
                <th scope="col" className="py-1.5 text-right font-medium">Resultado</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {eventos.map((e) => (
                <tr key={e.id} className="align-top">
                  <td className="num py-2 whitespace-nowrap">{formatDataHora(e.recebido_em)}</td>
                  <td className="py-2 font-mono text-xs">{e.evento}</td>
                  <td className="py-2">{e.loja ?? "—"}</td>
                  <td className="py-2 text-right">
                    {e.erro ? (
                      <span className="flex flex-col items-end gap-1">
                        <span className="text-negative">Erro: {e.erro}</span>
                        <Button size="sm" variant="outline" onClick={() => reprocessar(e.id)} disabled={rodando === e.id}>
                          {rodando === e.id ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Reprocessar
                        </Button>
                      </span>
                    ) : (
                      (e.resultado && (RESULTADO[e.resultado] ?? e.resultado)) || "—"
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

const TIPO_ALERTA: Record<string, string> = {
  estorno: "Estorno",
  contestacao: "Contestação no cartão",
  pagamento_desfeito: "Pagamento desfeito",
  pagamento_duplicado: "Pagamento duplicado",
  pagamento_cancelada: "Pagamento de mensalidade cancelada",
  pagamento_sem_mensalidade: "Pagamento sem mensalidade",
};

/** Alertas do Asaas em aberto (estorno, contestação, pagamento duplicado…). */
export function AlertasAsaas({ alertas, mostrarLoja = true }: { alertas: (Pick<AlertaAsaas, "id" | "tipo" | "mensagem" | "em"> & { loja?: string | null; loja_id?: string | null })[]; mostrarLoja?: boolean }) {
  const [resolvendo, setResolvendo] = useState<number | null>(null);
  const [, start] = useTransition();
  if (!alertas.length) return null;

  function resolver(id: number) {
    setResolvendo(id);
    start(async () => {
      const r = await resolverAlerta(id);
      setResolvendo(null);
      if (!r.ok) toast.error(r.erro ?? "Não foi possível marcar como resolvido.");
    });
  }

  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-warning/40 bg-warning-soft/40 p-4 shadow-card" aria-label="Alertas de pagamento">
      <h2 className="flex items-center gap-2 text-sm font-medium">
        <AlertTriangleIcon className="size-4 text-warning" aria-hidden />
        {alertas.length === 1 ? "1 alerta de pagamento" : `${alertas.length} alertas de pagamento`}
      </h2>
      <ul className="flex flex-col divide-y">
        {alertas.map((a) => (
          <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-medium">
                {TIPO_ALERTA[a.tipo] ?? a.tipo}
                {mostrarLoja && a.loja && (
                  <>
                    {" · "}
                    {a.loja_id ? (
                      <Link href={`/admin/lojas/${a.loja_id}`} className="underline underline-offset-4">
                        {a.loja}
                      </Link>
                    ) : (
                      a.loja
                    )}
                  </>
                )}
              </span>
              <span className="text-muted-foreground text-pretty">{a.mensagem}</span>
              <span className="text-xs text-muted-foreground">{formatDataHora(a.em)}</span>
            </span>
            <Button size="sm" variant="outline" onClick={() => resolver(a.id)} disabled={resolvendo === a.id}>
              {resolvendo === a.id ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Resolvido
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
