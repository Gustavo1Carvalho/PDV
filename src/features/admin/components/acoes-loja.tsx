"use client";

import { useState, useTransition } from "react";
import { Loader2Icon, LinkIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyInput } from "@/components/shared/currency-input";
import { ariaCampo, Field, FormAlert } from "@/components/shared/form";
import { formatarDocumento, formatarTelefone, somenteDigitos } from "@/lib/br";
import { formatBRL } from "@/lib/money";
import { acaoLoja, novoLinkDono, type AcaoLoja, type LinkDono } from "../actions";
import type { Ciclo, Plano } from "../queries";
import { PainelLinkDono } from "./link-dono";

type Campos = "nenhum" | "ate_opcional" | "ate" | "valor" | "desconto" | "plano" | "dia" | "dono" | "forma";

const CONFIG: Record<AcaoLoja, { titulo: string; descricao: string; campos: Campos; confirmar: string; perigo?: boolean }> = {
  liberar: {
    titulo: "Liberar a loja",
    descricao: "Tira o bloqueio e deixa a loja funcionar mesmo com mensalidade em atraso, até a data escolhida (ou sem prazo).",
    campos: "ate_opcional",
    confirmar: "Liberar",
  },
  regras_normais: {
    titulo: "Voltar às regras normais",
    descricao: "Desfaz a liberação: a loja volta a seguir o vencimento e a carência.",
    campos: "nenhum",
    confirmar: "Voltar às regras normais",
  },
  bloquear: { titulo: "Bloquear a loja", descricao: "A loja para na hora: não vende nem abre caixa. Os dados ficam guardados.", campos: "nenhum", confirmar: "Bloquear", perigo: true },
  cortesia: {
    titulo: "Cortesia",
    descricao: "Sem cobrança até a data. Mensalidades em aberto dentro desse período são canceladas.",
    campos: "ate",
    confirmar: "Dar cortesia",
  },
  encerrar_cortesia: { titulo: "Encerrar a cortesia", descricao: "A cobrança volta a partir de agora.", campos: "nenhum", confirmar: "Encerrar cortesia" },
  mudar_valor: {
    titulo: "Mudar o valor",
    descricao: "Valor combinado só com esta loja. Vale a partir da próxima mensalidade gerada; reajuste do plano não muda este valor.",
    campos: "valor",
    confirmar: "Mudar valor",
  },
  valor_do_plano: { titulo: "Voltar ao valor do plano", descricao: "A partir da próxima mensalidade gerada.", campos: "nenhum", confirmar: "Voltar ao valor do plano" },
  desconto: {
    titulo: "Desconto",
    descricao: "Desconto em cada mensalidade, por um número de meses (vazio = em todas). Valor zero tira o desconto.",
    campos: "desconto",
    confirmar: "Salvar desconto",
  },
  trocar_plano: {
    titulo: "Trocar de plano",
    descricao: "O plano novo (com valor e limites) vale a partir da próxima mensalidade.",
    campos: "plano",
    confirmar: "Trocar plano",
  },
  cancelar_troca_plano: { titulo: "Cancelar a troca de plano", descricao: "A loja continua no plano atual.", campos: "nenhum", confirmar: "Cancelar troca" },
  vencimento: { titulo: "Dia do vencimento", descricao: "Vale para as próximas mensalidades.", campos: "dia", confirmar: "Salvar" },
  dono: { titulo: "Dados do dono", descricao: "Contato usado na cobrança e no link de acesso.", campos: "dono", confirmar: "Salvar" },
  registrar_pagamento: {
    titulo: "Registrar pagamento",
    descricao: "Para pagamento recebido fora do sistema. A loja é liberada na hora.",
    campos: "forma",
    confirmar: "Registrar pagamento",
  },
  cancelar_mensalidade: { titulo: "Cancelar mensalidade", descricao: "A mensalidade deixa de ser cobrada.", campos: "nenhum", confirmar: "Cancelar mensalidade", perigo: true },
};

export type ContextoAcao = {
  lojaId: string;
  valorAtual: number;
  ciclo: Ciclo;
  diaVencimento: number;
  dono: { nome: string; email: string; whatsapp: string; documento: string };
  planos: Plano[];
  planoAtualId: string;
};

/** Botão que abre a ação (com observação obrigatória) e grava no histórico. */
export function BotaoAcao({
  acao,
  ctx,
  rotulo,
  mensalidadeId,
  variante = "outline",
  tamanho = "sm",
}: {
  acao: AcaoLoja;
  ctx: ContextoAcao;
  rotulo?: string;
  mensalidadeId?: string;
  variante?: "outline" | "ghost" | "default" | "destructive";
  tamanho?: "sm" | "default";
}) {
  const [aberto, setAberto] = useState(false);
  const c = CONFIG[acao];
  return (
    <>
      <Button variant={variante} size={tamanho} onClick={() => setAberto(true)}>
        {rotulo ?? c.titulo}
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-md">{aberto && <FormAcao acao={acao} ctx={ctx} mensalidadeId={mensalidadeId} onClose={() => setAberto(false)} />}</DialogContent>
      </Dialog>
    </>
  );
}

function FormAcao({ acao, ctx, mensalidadeId, onClose }: { acao: AcaoLoja; ctx: ContextoAcao; mensalidadeId?: string; onClose: () => void }) {
  const c = CONFIG[acao];
  const [ate, setAte] = useState("");
  const [valor, setValor] = useState(acao === "mudar_valor" ? ctx.valorAtual : 0);
  const [meses, setMeses] = useState("");
  const [planoId, setPlanoId] = useState("");
  const [ciclo, setCiclo] = useState<Ciclo>(ctx.ciclo);
  const [dia, setDia] = useState(String(ctx.diaVencimento));
  const [dono, setDono] = useState({ ...ctx.dono, whatsapp: formatarTelefone(ctx.dono.whatsapp), documento: formatarDocumento(ctx.dono.documento) });
  const [forma, setForma] = useState("pix");
  const [observacao, setObservacao] = useState("");
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();
  const plano = ctx.planos.find((p) => p.id === planoId);

  function escolherPlano(id: string, cic: Ciclo = ciclo) {
    const p = ctx.planos.find((x) => x.id === id);
    const ok: Ciclo = cic === "anual" && p?.valor_anual ? "anual" : "mensal";
    setPlanoId(id);
    setCiclo(ok);
    setValor(p ? (ok === "anual" ? (p.valor_anual ?? 0) : p.valor_mensal) : 0);
  }

  function dados(): Record<string, unknown> {
    switch (c.campos) {
      case "ate":
      case "ate_opcional":
        return { ate: ate || null };
      case "valor":
        return { valor };
      case "desconto":
        return { valor, meses: meses ? Number(meses) : null };
      case "plano":
        return { plano_id: planoId, ciclo, valor };
      case "dia":
        return { dia: Number(dia) };
      case "dono":
        return { nome: dono.nome, email: dono.email, whatsapp: somenteDigitos(dono.whatsapp), documento: dono.documento };
      case "forma":
        return { mensalidade_id: mensalidadeId, forma };
      default:
        return mensalidadeId ? { mensalidade_id: mensalidadeId } : {};
    }
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCampos({});
    if (c.campos === "ate" && !ate) return setCampos({ ate: "Escolha a data." });
    if (c.campos === "plano" && !planoId) return setCampos({ planoId: "Escolha o plano." });
    startSalvar(async () => {
      const r = await acaoLoja({ lojaId: ctx.lojaId, acao, dados: dados(), observacao });
      if (!r.ok) {
        setCampos(r.campos ?? {});
        setErro(r.erro ?? null);
        return;
      }
      toast.success(`${c.titulo}: feito.`, { description: "Ficou registrado no histórico da loja." });
      onClose();
    });
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{c.titulo}</DialogTitle>
        <DialogDescription>{c.descricao}</DialogDescription>
      </DialogHeader>
      <FormAlert>{erro}</FormAlert>

      {(c.campos === "ate" || c.campos === "ate_opcional") && (
        <Field id="ate" label={c.campos === "ate" ? "Até quando" : "Até quando (vazio = sem prazo)"} erro={campos.ate}>
          <Input {...ariaCampo("ate", campos.ate)} type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
        </Field>
      )}
      {(c.campos === "valor" || c.campos === "desconto") && (
        <Field id="valor-acao" label={c.campos === "valor" ? (ctx.ciclo === "anual" ? "Novo valor por ano" : "Novo valor por mês") : "Desconto por mensalidade"}>
          <CurrencyInput id="valor-acao" value={valor} onChange={setValor} max={c.campos === "desconto" ? ctx.valorAtual : undefined} />
        </Field>
      )}
      {c.campos === "desconto" && (
        <Field id="meses" label="Por quantas mensalidades" opcional dica="Vazio = em todas.">
          <Input {...ariaCampo("meses", undefined, "Vazio = em todas.")} value={meses} onChange={(e) => setMeses(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" />
        </Field>
      )}
      {c.campos === "plano" && (
        <>
          <Field id="planoId" label="Novo plano" erro={campos.planoId} dica={plano?.descricao ?? undefined}>
            <Select value={planoId} onValueChange={(v) => escolherPlano(v)}>
              <SelectTrigger id="planoId" className="w-full">
                <SelectValue placeholder="Escolha o plano" />
              </SelectTrigger>
              <SelectContent>
                {ctx.planos
                  .filter((p) => p.id !== ctx.planoAtualId)
                  .map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nome} · {formatBRL(p.valor_mensal)}/mês
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          {plano?.valor_anual && (
            <Field id="ciclo-acao" label="Cobrança">
              <Select value={ciclo} onValueChange={(v) => escolherPlano(planoId, v as Ciclo)}>
                <SelectTrigger id="ciclo-acao" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mensal">Mensal</SelectItem>
                  <SelectItem value="anual">Anual</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field id="valor-plano" label={ciclo === "anual" ? "Valor por ano" : "Valor por mês"} dica="Do plano. Mude para combinar um valor só com esta loja.">
            <CurrencyInput id="valor-plano" value={valor} onChange={setValor} disabled={!plano} />
          </Field>
        </>
      )}
      {c.campos === "dia" && (
        <Field id="dia" label="Dia do vencimento">
          <Select value={dia} onValueChange={setDia}>
            <SelectTrigger id="dia" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: 28 }, (_, i) => String(i + 1)).map((d) => (
                <SelectItem key={d} value={d}>
                  Todo dia {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      {c.campos === "dono" && (
        <>
          <Field id="dono-nome" label="Nome">
            <Input id="dono-nome" value={dono.nome} onChange={(e) => setDono({ ...dono, nome: e.target.value })} />
          </Field>
          <Field id="dono-email" label="E-mail">
            <Input id="dono-email" type="email" value={dono.email} onChange={(e) => setDono({ ...dono, email: e.target.value })} />
          </Field>
          <Field id="dono-whatsapp" label="WhatsApp">
            <Input id="dono-whatsapp" value={dono.whatsapp} onChange={(e) => setDono({ ...dono, whatsapp: formatarTelefone(e.target.value) })} inputMode="tel" />
          </Field>
          <Field id="dono-documento" label="CPF ou CNPJ">
            <Input id="dono-documento" value={dono.documento} onChange={(e) => setDono({ ...dono, documento: formatarDocumento(e.target.value) })} />
          </Field>
        </>
      )}
      {c.campos === "forma" && (
        <Field id="forma" label="Como foi pago">
          <Select value={forma} onValueChange={setForma}>
            <SelectTrigger id="forma" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pix">Pix</SelectItem>
              <SelectItem value="boleto">Boleto</SelectItem>
              <SelectItem value="cartao">Cartão</SelectItem>
              <SelectItem value="transferencia">Transferência</SelectItem>
              <SelectItem value="dinheiro">Dinheiro</SelectItem>
              <SelectItem value="outro">Outro</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      )}

      <Field id="observacao" label="Observação" erro={campos.observacao} dica="Obrigatória: o motivo fica no histórico, com o seu nome.">
        <Input
          {...ariaCampo("observacao", campos.observacao, "Obrigatória: o motivo fica no histórico, com o seu nome.")}
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          maxLength={300}
          autoFocus={c.campos === "nenhum"}
        />
      </Field>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Voltar
        </Button>
        <Button type="submit" variant={c.perigo ? "destructive" : "default"} disabled={salvando}>
          {salvando && <Loader2Icon className="animate-spin" />}
          {c.confirmar}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Gera um novo link de acesso para o dono (o anterior deixa de valer). */
export function BotaoNovoLink({ lojaId, dono, rotulo = "Gerar novo link de acesso" }: { lojaId: string; dono: string; rotulo?: string }) {
  const [aberto, setAberto] = useState(false);
  const [link, setLink] = useState<LinkDono | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [gerando, startGerar] = useTransition();

  function gerar() {
    setErro(null);
    startGerar(async () => {
      const r = await novoLinkDono(lojaId);
      if (!r.ok) return setErro(r.erro ?? "Não foi possível gerar o link.");
      setLink(r.link);
    });
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setLink(null);
          setAberto(true);
        }}
      >
        <LinkIcon /> {rotulo}
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Link de acesso do dono</DialogTitle>
            {!link && <DialogDescription>O link anterior deixa de funcionar. O novo vale 30 dias, uma vez só.</DialogDescription>}
          </DialogHeader>
          <FormAlert>{erro}</FormAlert>
          {link ? (
            <PainelLinkDono link={link} dono={dono} />
          ) : (
            <DialogFooter>
              <Button variant="ghost" onClick={() => setAberto(false)}>
                Voltar
              </Button>
              <Button onClick={gerar} disabled={gerando}>
                {gerando && <Loader2Icon className="animate-spin" />}
                Gerar link
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
