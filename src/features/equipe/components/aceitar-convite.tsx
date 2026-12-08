"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { ariaCampo, Field, FormAlert, PasswordInput, SubmitButton, useErrosDeCampo } from "@/components/shared/form";
import { ESTADO_INICIAL } from "@/lib/forms";
import { aceitarConvite, cadastrarPorConvite, sairParaConvite } from "../actions";

/** Quem já está logado: aceita com a conta atual (ou sai e usa outra). */
export function AceitarConvite({ token, email, loja }: { token: string; email: string; loja: string }) {
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();
  const [saindo, startSair] = useTransition();

  function aceitar() {
    setErro(null);
    startSalvar(async () => {
      const r = await aceitarConvite(token);
      if (!r.ok) return void setErro(r.erro);
      // Carregamento completo: o cookie da loja nova já vale na primeira tela.
      window.location.assign(r.destino);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <FormAlert>{erro}</FormAlert>
      <p className="rounded-xl border bg-muted/40 px-4 py-3 text-sm">
        Você está entrando como <span className="font-medium">{email}</span>.
      </p>
      <Button size="lg" onClick={aceitar} disabled={salvando || saindo}>
        {salvando && <Loader2Icon className="animate-spin" />}
        Aceitar e entrar na {loja}
      </Button>
      <Button variant="ghost" disabled={salvando || saindo} onClick={() => startSair(() => sairParaConvite(token))}>
        {saindo && <Loader2Icon className="animate-spin" />}
        Não é você? Usar outra conta
      </Button>
    </div>
  );
}

/** Quem não tem conta: cria a conta e já entra na loja. */
export function CadastroConvite({ token, nome }: { token: string; nome: string }) {
  const [estado, acao] = useActionState(cadastrarPorConvite, ESTADO_INICIAL);
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);

  useEffect(() => {
    if (estado.ok && estado.destino) window.location.assign(estado.destino);
  }, [estado]);

  if (estado.ok && !estado.destino) {
    return (
      <EmptyState
        illustration="cupom"
        title="Confira seu e-mail"
        description={`Sua conta já está ligada à loja. Enviamos um link de confirmação para ${estado.mensagem}: abra o link e você entra direto na loja.`}
        className="px-0"
      />
    );
  }

  return (
    <form action={acao} onChange={onChange} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="token" value={token} />
      <FormAlert>{estado.erro}</FormAlert>

      <Field id="nome" label="Seu nome" erro={c.nome}>
        <Input {...ariaCampo("nome", c.nome)} autoComplete="name" defaultValue={estado.valores?.nome ?? nome} />
      </Field>

      <Field id="email" label="E-mail" erro={c.email}>
        <Input {...ariaCampo("email", c.email)} type="email" autoComplete="email" defaultValue={estado.valores?.email} />
      </Field>

      <Field id="senha" label="Crie uma senha" erro={c.senha} dica="Pelo menos 8 caracteres.">
        <PasswordInput {...ariaCampo("senha", c.senha, "Pelo menos 8 caracteres.")} autoComplete="new-password" />
      </Field>

      <SubmitButton>{estado.ok ? "Entrando…" : "Criar acesso e entrar"}</SubmitButton>
    </form>
  );
}
