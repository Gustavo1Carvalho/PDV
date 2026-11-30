import { z } from "zod";

const email = z.string().trim().toLowerCase().pipe(z.email("Informe um e-mail válido."));
const senhaNova = z
  .string()
  .min(8, "A senha precisa de pelo menos 8 caracteres.")
  .max(72, "A senha pode ter no máximo 72 caracteres.");

export const entrarSchema = z.object({
  email,
  senha: z.string().min(1, "Informe a senha."),
  next: z.string().optional(),
});

export const cadastrarSchema = z.object({
  nome: z.string().trim().min(2, "Informe seu nome.").max(80, "Nome muito longo."),
  email,
  senha: senhaNova,
});

export const recuperarSchema = z.object({ email });

export const redefinirSchema = z
  .object({ senha: senhaNova, confirmacao: z.string() })
  .refine((d) => d.senha === d.confirmacao, { path: ["confirmacao"], message: "As senhas não conferem." });
