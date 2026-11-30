"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { CurrencyInput } from "@/components/shared/currency-input";
import { Field, FormAlert, SubmitButton, useErrosDeCampo } from "@/components/shared/form";
import { ESTADO_INICIAL } from "@/lib/forms";
import { abrirCaixa } from "../actions";

export function AbrirCaixaForm() {
  const [estado, acao] = useActionState(abrirCaixa, ESTADO_INICIAL);
  const [fundo, setFundo] = useState(0);
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);

  useEffect(() => {
    if (estado.ok) toast.success("Caixa aberto", { description: "Bom trabalho! Já pode vender." });
  }, [estado]);

  return (
    <form action={acao} onChange={onChange} className="flex flex-col gap-4" noValidate>
      <FormAlert>{estado.erro}</FormAlert>
      <Field id="fundo-visivel" label="Fundo de troco" erro={c.fundo} dica="Dinheiro que já está na gaveta para dar troco.">
        <CurrencyInput id="fundo-visivel" value={fundo} onChange={setFundo} size="lg" autoFocus />
      </Field>
      <input type="hidden" name="fundo" value={fundo} />
      <SubmitButton>Abrir caixa</SubmitButton>
    </form>
  );
}
