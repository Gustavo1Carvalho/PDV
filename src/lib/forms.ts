import type { z } from "zod";

/** Estado devolvido pelas Server Actions de formulário (useActionState). */
export type EstadoForm = {
  /** mensagem geral (topo do formulário) */
  erro?: string;
  /** erro por campo */
  campos?: Record<string, string>;
  /** valores digitados, para não perder o que a pessoa escreveu */
  valores?: Record<string, string>;
  ok?: boolean;
  mensagem?: string;
  /** para onde o navegador deve ir com carregamento completo (window.location) */
  destino?: string;
};

export const ESTADO_INICIAL: EstadoForm = {};

/** Primeiro erro de cada campo, no formato { campo: mensagem }. */
export function errosDeCampo(error: z.ZodError): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const issue of error.issues) {
    const chave = issue.path.join(".") || "_";
    campos[chave] ??= issue.message;
  }
  return campos;
}

/** FormData → objeto de strings (ignora arquivos e senhas no eco de valores). */
export function valoresDe(fd: FormData, ignorar: string[] = ["senha", "confirmacao"]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v === "string" && !ignorar.includes(k) && !k.startsWith("$")) out[k] = v;
  }
  return out;
}
