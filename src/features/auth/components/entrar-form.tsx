"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { ariaCampo, Field, FormAlert, useErrosDeCampo, PasswordInput, SubmitButton } from "@/components/shared/form";
import { ESTADO_INICIAL } from "@/lib/forms";
import { entrar } from "../actions";

export function EntrarForm() {
  const [estado, acao] = useActionState(entrar, ESTADO_INICIAL);
  const params = useSearchParams();
  const linkInvalido = params.get("erro") === "link";
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);

  return (
    <form action={acao} onChange={onChange} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={params.get("next") ?? ""} />
      <FormAlert>
        {estado.erro ?? (linkInvalido ? "Este link é inválido ou expirou. Entre com sua senha ou peça um novo link." : null)}
      </FormAlert>

      <Field id="email" label="E-mail" erro={c.email}>
        <Input {...ariaCampo("email", c.email)} type="email" autoComplete="email" autoFocus defaultValue={estado.valores?.email} />
      </Field>

      <Field id="senha" label="Senha" erro={c.senha}>
        <PasswordInput {...ariaCampo("senha", c.senha)} autoComplete="current-password" />
      </Field>

      <div className="-mt-1 flex justify-end">
        <Link href="/recuperar-senha" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Esqueci minha senha
        </Link>
      </div>

      <SubmitButton>Entrar</SubmitButton>
    </form>
  );
}
