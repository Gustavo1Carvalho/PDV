"use client";

import { useActionState } from "react";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { ariaCampo, Field, FormAlert, useErrosDeCampo, PasswordInput, SubmitButton } from "@/components/shared/form";
import { ESTADO_INICIAL } from "@/lib/forms";
import { cadastrar } from "../actions";

export function CadastrarForm() {
  const [estado, acao] = useActionState(cadastrar, ESTADO_INICIAL);
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);

  if (estado.ok) {
    return (
      <EmptyState
        illustration="cupom"
        title="Confira seu e-mail"
        description={`Enviamos um link de confirmação para ${estado.mensagem}. Abra o link para ativar sua conta e criar sua loja.`}
        className="px-0"
      />
    );
  }

  return (
    <form action={acao} onChange={onChange} className="flex flex-col gap-4" noValidate>
      <FormAlert>{estado.erro}</FormAlert>

      <Field id="nome" label="Seu nome" erro={c.nome}>
        <Input {...ariaCampo("nome", c.nome)} autoComplete="name" autoFocus defaultValue={estado.valores?.nome} />
      </Field>

      <Field id="email" label="E-mail" erro={c.email}>
        <Input {...ariaCampo("email", c.email)} type="email" autoComplete="email" defaultValue={estado.valores?.email} />
      </Field>

      <Field id="senha" label="Senha" erro={c.senha} dica="Pelo menos 8 caracteres.">
        <PasswordInput {...ariaCampo("senha", c.senha, "Pelo menos 8 caracteres.")} autoComplete="new-password" />
      </Field>

      <SubmitButton>Criar conta e testar grátis</SubmitButton>
      <p className="text-center text-xs text-pretty text-muted-foreground">
        14 dias grátis, sem cartão de crédito. Ao criar a conta você concorda com os termos de uso.
      </p>
    </form>
  );
}
