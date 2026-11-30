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
