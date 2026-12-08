import { z } from "zod";
import { normalizarCNPJ, somenteDigitos, validarCNPJ, validarTelefone } from "@/lib/br";
import { SEGMENTOS } from "@/lib/segmentos";

const opcional = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const criarLojaSchema = z.object({
  segmento: z.enum(SEGMENTOS, "Escolha o tipo do seu negócio."),
  nome: z.string().trim().min(2, "O nome precisa de pelo menos 2 letras.").max(80, "Nome muito longo."),
  cnpj: z.preprocess(
    opcional,
    z
      .string()
      .transform(normalizarCNPJ)
      .refine(validarCNPJ, "CNPJ inválido. Confira os números e letras.")
      .optional(),
  ),
  telefone: z.preprocess(
    opcional,
    z.string().transform(somenteDigitos).refine(validarTelefone, "Telefone inválido. Use DDD + número.").optional(),
  ),
});

export type CriarLoja = z.infer<typeof criarLojaSchema>;

/** Configurações da loja (só o dono altera). Desconto em % inteiro (0 a 100). */
export const configLojaSchema = z.object({
  nome: criarLojaSchema.shape.nome,
  cnpj: criarLojaSchema.shape.cnpj,
  telefone: criarLojaSchema.shape.telefone,
  descontoMax: z.coerce.number("Informe o desconto máximo.").int("Use um número inteiro, sem vírgula.").min(0, "Mínimo 0%.").max(100, "Máximo 100%."),
  vendaSemEstoque: z.enum(["avisar", "bloquear"], "Escolha o que fazer quando faltar estoque."),
  /** opcional: entra na mensagem de cobrança do fiado */
  chavePix: z.preprocess(opcional, z.string().trim().min(3, "Chave Pix muito curta.").max(140, "Chave Pix muito longa (até 140 letras).").optional()),
});
