"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircleIcon, EyeIcon, EyeOffIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Rótulo + controle + dica/erro, com ligações de acessibilidade. */
export function Field({
  id,
  label,
  erro,
  dica,
  opcional,
  children,
  className,
}: {
  id: string;
  label: string;
  erro?: string;
  dica?: string;
  opcional?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id} className="flex items-baseline gap-1.5">
        {label}
        {opcional && <span className="text-xs font-normal text-muted-foreground">(opcional)</span>}
      </Label>
      {children}
      {erro ? (
        <p id={`${id}-erro`} className="text-xs text-negative" role="alert">
          {erro}
        </p>
      ) : dica ? (
        <p id={`${id}-dica`} className="text-xs text-muted-foreground">
          {dica}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Erros de campo que somem quando a pessoa mexe no campo. Sem isso, a mensagem
 * do envio anterior ("Escolha o tipo…") continuava na tela mesmo depois de
 * corrigido. Ligue `onChange` no <form>; os erros voltam no próximo envio.
 */
export function useErrosDeCampo(campos: Record<string, string> | undefined) {
  const [editados, setEditados] = useState<{ origem: typeof campos; nomes: Set<string> }>({ origem: campos, nomes: new Set() });
  // Novo resultado do servidor: zera a lista de campos editados.
  let atual = editados;
  if (editados.origem !== campos) {
    atual = { origem: campos, nomes: new Set() };
    setEditados(atual);
  }
  const erros: Record<string, string | undefined> = {};
  for (const [nome, msg] of Object.entries(campos ?? {})) erros[nome] = atual.nomes.has(nome) ? undefined : msg;

  const onChange = (e: React.FormEvent<HTMLFormElement>) => {
    const nome = (e.target as HTMLInputElement).name;
    if (!nome || !campos?.[nome] || atual.nomes.has(nome)) return;
    setEditados({ origem: campos, nomes: new Set(atual.nomes).add(nome) });
  };
  return { erros, onChange };
}

/** Props de acessibilidade para o controle dentro de <Field>. */
export const ariaCampo = (id: string, erro?: string, dica?: string) => ({
  id,
  name: id,
  "aria-invalid": erro ? true : undefined,
  "aria-describedby": erro ? `${id}-erro` : dica ? `${id}-dica` : undefined,
});

export function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const [visivel, setVisivel] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visivel ? "text" : "password"} className={cn("pr-11", props.className)} />
      <button
        type="button"
        onClick={() => setVisivel((v) => !v)}
        aria-label={visivel ? "Ocultar senha" : "Mostrar senha"}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
      >
        {visivel ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
      </button>
    </div>
  );
}

export function SubmitButton({ children, className, disabled, ...props }: React.ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" disabled={pending || disabled} className={cn("w-full", className)} {...props}>
      {pending && <Loader2Icon className="animate-spin" />}
      {children}
    </Button>
  );
}

export function FormAlert({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-lg bg-negative-soft px-3 py-2.5 text-sm text-negative animate-fade-up">
      <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
