"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { CurrencyInput } from "@/components/shared/currency-input";
import { Field, FormAlert, SubmitButton, useErrosDeCampo } from "@/components/shared/form";
import { ESTADO_INICIAL } from "@/lib/forms";
import { formatBRL } from "@/lib/money";
import { abrirCaixa } from "../actions";
import { fundoForaDoNormal } from "../fundo";

/** `sugestao`: o que ficou na gaveta no último fechamento (o operador pode mudar). */
export function AbrirCaixaForm({ sugestao = null }: { sugestao?: number | null }) {
  const [estado, acao] = useActionState(abrirCaixa, ESTADO_INICIAL);
  const [fundo, setFundo] = useState(sugestao ?? 0);
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);
  // Fundo fora do normal (ex.: digitou por cima do sugerido): pede um segundo clique.
  const [confirmado, setConfirmado] = useState<number | null>(null);
  const [avisar, setAvisar] = useState(false);
  const estranho = fundoForaDoNormal(fundo, sugestao);

  useEffect(() => {
    if (estado.ok) toast.success("Caixa aberto", { description: "Bom trabalho! Já pode vender." });
  }, [estado]);

  return (
    <form
      action={acao}
      onChange={onChange}
      onSubmit={(e) => {
        if (estranho && confirmado !== fundo) {
          e.preventDefault();
          setAvisar(true);
          setConfirmado(fundo);
        }
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <FormAlert>{estado.erro}</FormAlert>
      <Field
        id="fundo-visivel"
        label="Fundo de troco"
        erro={c.fundo}
        dica={
          sugestao !== null
            ? `Sugerido: ${formatBRL(sugestao)}, o que ficou na gaveta no último fechamento. Confira e ajuste se precisar.`
            : "Dinheiro que já está na gaveta para dar troco."
        }
      >
        <CurrencyInput
          id="fundo-visivel"
          value={fundo}
          onChange={(v) => {
            setFundo(v);
            setAvisar(false);
            setConfirmado(null);
          }}
          size="lg"
          autoFocus
        />
      </Field>
      {avisar && estranho && (
        <p role="alert" className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm">
          O fundo de troco ficou em <strong className="num">{formatBRL(fundo)}</strong>. Está certo? Se estiver, clique de novo em
          “Abrir caixa”. Se não, corrija o valor.
        </p>
      )}
      <input type="hidden" name="fundo" value={fundo} />
      <SubmitButton>{avisar && estranho ? `Abrir com ${formatBRL(fundo)}` : "Abrir caixa"}</SubmitButton>
    </form>
  );
}
