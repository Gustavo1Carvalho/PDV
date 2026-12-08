"use client";

import { useState, useTransition } from "react";
import { Loader2Icon, PencilIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CurrencyInput } from "@/components/shared/currency-input";
import { ariaCampo, Field, FormAlert } from "@/components/shared/form";
import { formatInteiro } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { SEGMENTO_INFO, SEGMENTOS, type Segmento } from "@/lib/segmentos";
import { cn } from "@/lib/utils";
import { salvarPlano } from "../actions";
import type { Plano } from "../queries";

const segmentosTexto = (s: Segmento[]) => (s.length === 0 || s.length === SEGMENTOS.length ? "Todos os tipos de loja" : s.map((x) => SEGMENTO_INFO[x].nome).join(", "));
const limiteTexto = (n: number | null, um: string, varios: string) => (n == null ? `${varios} sem limite` : n === 1 ? `1 ${um}` : `até ${formatInteiro(n)} ${varios}`);

export function ListaPlanos({ planos }: { planos: Plano[] }) {
  const [editando, setEditando] = useState<Plano | "novo" | null>(null);
  return (
    <>
      <div className="flex justify-end">
        <Button onClick={() => setEditando("novo")}>
          <PlusIcon /> Novo plano
        </Button>
      </div>
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3" aria-label="Planos">
        {planos.map((p) => (
          <li key={p.id} className={cn("flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card", !p.ativo && "opacity-70")}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col">
                <h2 className="text-lg font-semibold">{p.nome}</h2>
                <p className="num text-sm">
                  {formatBRL(p.valor_mensal)}/mês
                  {p.valor_anual && <span className="text-muted-foreground"> · {formatBRL(p.valor_anual)}/ano</span>}
                </p>
              </div>
              {!p.ativo && <Badge variant="outline">Desativado</Badge>}
            </div>
            {p.descricao && <p className="text-sm text-pretty text-muted-foreground">{p.descricao}</p>}
            <ul className="flex flex-col gap-0.5 text-sm">
              <li>{segmentosTexto(p.segmentos)}</li>
              <li>{limiteTexto(p.max_caixas, "caixa aberto", "caixas abertos")}</li>
              <li>{limiteTexto(p.max_usuarios, "usuário", "usuários")}</li>
            </ul>
            <div className="mt-auto flex items-center justify-between border-t pt-3">
              <span className="text-sm text-muted-foreground">{p.lojas === 1 ? "1 loja" : `${formatInteiro(p.lojas)} lojas`}</span>
              <Button variant="outline" size="sm" onClick={() => setEditando(p)} aria-label={`Editar o plano ${p.nome}`}>
                <PencilIcon /> Editar
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={editando !== null} onOpenChange={(v) => !v && setEditando(null)}>
        <DialogContent className="sm:max-w-lg">{editando && <FormPlano plano={editando === "novo" ? null : editando} onClose={() => setEditando(null)} />}</DialogContent>
      </Dialog>
    </>
  );
}

function FormPlano({ plano, onClose }: { plano: Plano | null; onClose: () => void }) {
  const [nome, setNome] = useState(plano?.nome ?? "");
  const [descricao, setDescricao] = useState(plano?.descricao ?? "");
  const [valorMensal, setValorMensal] = useState(plano?.valor_mensal ?? 0);
  const [valorAnual, setValorAnual] = useState(plano?.valor_anual ?? 0);
  const [segmentos, setSegmentos] = useState<Segmento[]>(plano?.segmentos ?? []);
  const [maxCaixas, setMaxCaixas] = useState(plano?.max_caixas?.toString() ?? "");
  const [maxUsuarios, setMaxUsuarios] = useState(plano?.max_usuarios?.toString() ?? "");
  const [ativo, setAtivo] = useState(plano?.ativo ?? true);
  const [aplicarLojas, setAplicarLojas] = useState(false);
  const [observacao, setObservacao] = useState("");
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();
  const mudouPreco = plano != null && (valorMensal !== plano.valor_mensal || (valorAnual || null) !== plano.valor_anual);

  function alternarSegmento(s: Segmento) {
    setSegmentos((atual) => (atual.includes(s) ? atual.filter((x) => x !== s) : [...atual, s]));
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCampos({});
    startSalvar(async () => {
      const r = await salvarPlano({
        id: plano?.id,
        nome,
        descricao,
        valorMensal,
        valorAnual: valorAnual || undefined,
        segmentos,
        maxCaixas,
        maxUsuarios,
        ativo,
        aplicarLojas: mudouPreco && aplicarLojas,
        observacao,
      });
      if (!r.ok) {
        setCampos(r.campos ?? {});
        setErro(r.erro ?? null);
        return;
      }
      toast.success(plano ? `Plano ${nome} salvo.` : `Plano ${nome} criado.`, {
        description: mudouPreco ? (aplicarLojas ? "As lojas do plano pagam o novo valor a partir da próxima mensalidade." : "As lojas que já estão no plano continuam com o valor antigo.") : undefined,
      });
      onClose();
    });
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{plano ? `Editar o plano ${plano.nome}` : "Novo plano"}</DialogTitle>
        <DialogDescription>Mudar o preço não muda o que as lojas já pagam, a não ser que você marque para aplicar.</DialogDescription>
      </DialogHeader>
      <FormAlert>{erro}</FormAlert>
      <Field id="plano-nome" label="Nome" erro={campos.nome}>
        <Input {...ariaCampo("plano-nome", campos.nome)} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} />
      </Field>
      <Field id="plano-descricao" label="Descrição curta" opcional erro={campos.descricao} dica="Aparece para o dono em Minha assinatura.">
        <Input {...ariaCampo("plano-descricao", campos.descricao, "Aparece para o dono em Minha assinatura.")} value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={200} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="plano-mensal" label="Valor mensal" erro={campos.valorMensal}>
          <CurrencyInput id="plano-mensal" value={valorMensal} onChange={setValorMensal} />
        </Field>
        <Field id="plano-anual" label="Valor anual" opcional dica="Ex.: pague 10 meses e use 12.">
          <CurrencyInput id="plano-anual" value={valorAnual} onChange={setValorAnual} aria-describedby="plano-anual-dica" />
        </Field>
        <Field id="plano-caixas" label="Caixas abertos ao mesmo tempo" opcional erro={campos.maxCaixas} dica="Vazio = sem limite.">
          <Input {...ariaCampo("plano-caixas", campos.maxCaixas, "Vazio = sem limite.")} value={maxCaixas} onChange={(e) => setMaxCaixas(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" />
        </Field>
        <Field id="plano-usuarios" label="Usuários com acesso" opcional erro={campos.maxUsuarios} dica="Vazio = sem limite.">
          <Input {...ariaCampo("plano-usuarios", campos.maxUsuarios, "Vazio = sem limite.")} value={maxUsuarios} onChange={(e) => setMaxUsuarios(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Vale para</legend>
        <div className="flex flex-wrap gap-2">
          {SEGMENTOS.map((s) => (
            <label key={s} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm", segmentos.includes(s) && "border-brand bg-brand-soft")}>
              <input type="checkbox" className="accent-brand" checked={segmentos.includes(s)} onChange={() => alternarSegmento(s)} />
              {SEGMENTO_INFO[s].nome}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Nenhum marcado = todos os tipos de loja.</p>
      </fieldset>
      {plano && (
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            Plano ativo
            <span className="block text-xs text-muted-foreground">Desativado não aparece para lojas novas; as lojas dele continuam funcionando.</span>
          </span>
          <Switch checked={ativo} onCheckedChange={setAtivo} aria-label="Plano ativo" />
        </label>
      )}
      {mudouPreco && (
        <label className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          <input type="checkbox" className="mt-0.5 accent-brand" checked={aplicarLojas} onChange={(e) => setAplicarLojas(e.target.checked)} />
          <span>
            Aplicar às lojas atuais a partir da próxima mensalidade
            <span className="block text-xs">
              {plano.lojas === 1 ? "1 loja está" : `${formatInteiro(plano.lojas)} lojas estão`} neste plano. Lojas com valor combinado só para elas não mudam.
            </span>
          </span>
        </label>
      )}
      {plano && (
        <Field id="plano-observacao" label="Observação" erro={campos.observacao} dica="Obrigatória: o motivo fica no histórico dos planos.">
          <Input {...ariaCampo("plano-observacao", campos.observacao, "Obrigatória: o motivo fica no histórico dos planos.")} value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={300} />
        </Field>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Voltar
        </Button>
        <Button type="submit" disabled={salvando}>
          {salvando && <Loader2Icon className="animate-spin" />}
          {plano ? "Salvar plano" : "Criar plano"}
        </Button>
      </DialogFooter>
    </form>
  );
}
