"use client";

import { useActionState } from "react";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { ariaCampo, Field, FormAlert, useErrosDeCampo, PasswordInput, SubmitButton } from "@/components/shared/form";
import { ESTADO_INICIAL } from "@/lib/forms";
import { recuperarSenha, redefinirSenha } from "../actions";

export function RecuperarForm() {
  const [estado, acao] = useActionState(recuperarSenha, ESTADO_INICIAL);
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);

  if (estado.ok) {
    return (
      <EmptyState
        illustration="cupom"
        title="Verifique seu e-mail"
        description={`Se existir uma conta para ${estado.mensagem}, você vai receber um link para criar uma nova senha.`}
        className="px-0"
      />
    );
  }

  return (
    <form action={acao} onChange={onChange} className="flex flex-col gap-4" noValidate>
      <FormAlert>{estado.erro}</FormAlert>
      <Field id="email" label="E-mail da conta" erro={c.email}>
        <Input {...ariaCampo("email", c.email)} type="email" autoComplete="email" autoFocus defaultValue={estado.valores?.email} />
      </Field>
      <SubmitButton>Enviar link</SubmitButton>
    </form>
  );
}

export function RedefinirForm() {
  const [estado, acao] = useActionState(redefinirSenha, ESTADO_INICIAL);
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);
  return (
    <form action={acao} onChange={onChange} className="flex flex-col gap-4" noValidate>
      <FormAlert>{estado.erro}</FormAlert>
      <Field id="senha" label="Nova senha" erro={c.senha} dica="Pelo menos 8 caracteres.">
        <PasswordInput {...ariaCampo("senha", c.senha, "Pelo menos 8 caracteres.")} autoComplete="new-password" autoFocus />
      </Field>
      <Field id="confirmacao" label="Repita a nova senha" erro={c.confirmacao}>
        <PasswordInput {...ariaCampo("confirmacao", c.confirmacao)} autoComplete="new-password" />
      </Field>
      <SubmitButton>Salvar nova senha</SubmitButton>
    </form>
  );
}
