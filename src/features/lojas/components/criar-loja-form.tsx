"use client";

import { useActionState, useEffect, useState } from "react";
import { CheckIcon, FuelIcon, Loader2Icon, ShoppingBasketIcon, TruckIcon, type LucideIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ariaCampo, Field, FormAlert, useErrosDeCampo, SubmitButton } from "@/components/shared/form";
import { formatarCNPJ, formatarTelefone } from "@/lib/br";
import { ESTADO_INICIAL } from "@/lib/forms";
import { SEGMENTO_INFO, SEGMENTOS, type Segmento } from "@/lib/segmentos";
import { cn } from "@/lib/utils";
import { criarLoja } from "../actions";

const ICONES: Record<Segmento, LucideIcon> = { comercio: ShoppingBasketIcon, posto: FuelIcon, distribuidora: TruckIcon };

const CATALOGO: Record<Segmento, string> = {
  comercio: "17 produtos de mercearia, hortifrúti, padaria e limpeza",
  posto: "4 combustíveis com tanques e bicos, mais 8 itens de conveniência",
  distribuidora: "15 bebidas, 10 delas com preço de caixa fechada",
};

export function CriarLojaForm() {
  const [estado, acao] = useActionState(criarLoja, ESTADO_INICIAL);
  const [segmento, setSegmento] = useState<Segmento | null>((estado.valores?.segmento as Segmento) ?? null);
  const [cnpj, setCnpj] = useState(estado.valores?.cnpj ?? "");
  const [telefone, setTelefone] = useState(estado.valores?.telefone ?? "");
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);

  // Loja criada: abre o painel com carregamento completo da página.
  useEffect(() => {
    if (estado.destino) window.location.assign(estado.destino);
  }, [estado.destino]);

  if (estado.ok) {
    return (
      <div role="status" className="flex items-center gap-3 rounded-2xl border bg-card p-5 shadow-card animate-fade-up">
        <Loader2Icon className="size-5 animate-spin text-brand" />
        <div className="flex flex-col">
          <span className="font-medium">Loja criada!</span>
          <span className="text-sm text-muted-foreground">Abrindo seu painel…</span>
        </div>
      </div>
    );
  }

  return (
    <form action={acao} onChange={onChange} className="flex flex-col gap-8" noValidate>
      <FormAlert>{estado.erro}</FormAlert>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-sm font-medium">Qual é o seu negócio?</legend>
        <div role="radiogroup" aria-describedby={c.segmento ? "segmento-erro" : undefined} className="grid gap-3 sm:grid-cols-3">
          {SEGMENTOS.map((s) => {
            const Icon = ICONES[s];
            const ativo = segmento === s;
            return (
              <label
                key={s}
                className={cn(
                  "relative flex cursor-pointer flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card transition-[border-color,background-color] has-focus-visible:ring-3 has-focus-visible:ring-ring/40",
                  "hover:border-foreground/20",
                  ativo && "border-brand bg-brand-soft ring-1 ring-brand hover:border-brand",
                )}
              >
                <input type="radio" name="segmento" value={s} checked={ativo} onChange={() => setSegmento(s)} className="sr-only" />
                <span className="flex items-center justify-between">
                  <span className={cn("grid size-10 place-items-center rounded-xl bg-muted", ativo && "bg-card")}>
                    <Icon className={cn("size-5 text-muted-foreground", ativo && "text-brand")} />
                  </span>
                  {ativo && (
                    <span className="grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
                      <CheckIcon className="size-3" />
                    </span>
                  )}
                </span>
                <span className="flex flex-col gap-1">
                  <span className="font-medium">{SEGMENTO_INFO[s].nome}</span>
                  <span className="text-xs text-pretty text-muted-foreground">{SEGMENTO_INFO[s].descricao}</span>
                </span>
              </label>
            );
          })}
        </div>
        {c.segmento ? (
          <p id="segmento-erro" role="alert" className="text-xs text-negative">{c.segmento}</p>
        ) : segmento ? (
          <p className="text-xs text-muted-foreground animate-fade-up">
            Vamos carregar um catálogo de exemplo: {CATALOGO[segmento]}. Você ajusta preços e estoques depois.
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="nome" label="Nome da loja" erro={c.nome} className="sm:col-span-2">
          <Input
            {...ariaCampo("nome", c.nome)}
            autoComplete="organization"
            placeholder={segmento === "posto" ? "Ex.: Posto Estrela do Sul" : segmento === "distribuidora" ? "Ex.: Distribuidora Gelada" : "Ex.: Mercadinho Bom Preço"}
            defaultValue={estado.valores?.nome}
          />
        </Field>
        <Field id="cnpj" label="CNPJ" opcional erro={c.cnpj}>
          <Input
            {...ariaCampo("cnpj", c.cnpj)}
            inputMode="text"
            autoCapitalize="characters"
            placeholder="00.000.000/0000-00"
            value={cnpj}
            onChange={(e) => setCnpj(formatarCNPJ(e.target.value))}
            className="num"
          />
        </Field>
        <Field id="telefone" label="Telefone" opcional erro={c.telefone}>
          <Input
            {...ariaCampo("telefone", c.telefone)}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="(11) 98765-4321"
            value={telefone}
            onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
            className="num"
          />
        </Field>
      </div>

      <SubmitButton>Criar minha loja</SubmitButton>
    </form>
  );
}
