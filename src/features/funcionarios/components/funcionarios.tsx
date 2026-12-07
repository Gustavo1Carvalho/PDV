"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ariaCampo, Field, FormAlert, SubmitButton, useErrosDeCampo } from "@/components/shared/form";
import { ESTADO_INICIAL } from "@/lib/forms";
import { alternarFuncionario, criarFuncionario } from "../actions";

const FUNCAO = { frentista: "Frentista", vendedor: "Vendedor", entregador: "Entregador", operador: "Operador" } as const;
type Funcao = keyof typeof FUNCAO;
/** Opções para cadastrar. "Operador" só aparece em cadastros antigos: quem opera o caixa entra pela Equipe. */
const FUNCOES_NOVAS = ["vendedor", "frentista", "entregador"] as const satisfies Funcao[];

export function Funcionarios({
  lista,
  podeEditar,
  funcaoPadrao,
}: {
  lista: { id: string; nome: string; funcao: Funcao; ativo: boolean }[];
  podeEditar: boolean;
  funcaoPadrao: Funcao;
}) {
  const [estado, acao] = useActionState(criarFuncionario, ESTADO_INICIAL);
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);
  const [, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const tratado = useRef<typeof estado | null>(null);

  useEffect(() => {
    if (estado.ok && tratado.current !== estado) {
      tratado.current = estado;
      toast.success(estado.mensagem);
      form.current?.reset();
    }
  }, [estado]);

  return (
    <div className="flex flex-col gap-4">
      {lista.length ? (
        <ul className="flex flex-col divide-y rounded-xl border">
          {lista.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="flex min-w-0 items-center gap-2">
                <span className={f.ativo ? "font-medium" : "text-muted-foreground line-through"}>{f.nome}</span>
                <Badge variant="secondary">{FUNCAO[f.funcao]}</Badge>
              </span>
              {podeEditar && (
                <Button variant="ghost" size="sm" onClick={() => startTransition(() => alternarFuncionario(f.id, !f.ativo))}>
                  {f.ativo ? "Desativar" : "Reativar"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">Ninguém cadastrado ainda.</p>
      )}

      {podeEditar && (
        <form ref={form} action={acao} onChange={onChange} className="grid items-start gap-3 sm:grid-cols-[1fr_10rem_auto]" noValidate>
          <div className="sm:col-span-3"><FormAlert>{estado.erro}</FormAlert></div>
          <Field id="nome" label="Nome" erro={c.nome}>
            <Input {...ariaCampo("nome", c.nome)} placeholder="Ex.: Zé" defaultValue={estado.valores?.nome} />
          </Field>
          <Field id="funcao" label="Função" erro={c.funcao}>
            <Select name="funcao" defaultValue={funcaoPadrao}>
              <SelectTrigger id="funcao" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FUNCOES_NOVAS.map((k) => (
                  <SelectItem key={k} value={k}>{FUNCAO[k]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <SubmitButton size="default" className="w-auto sm:mt-[22px]">Adicionar</SubmitButton>
        </form>
      )}
    </div>
  );
}
