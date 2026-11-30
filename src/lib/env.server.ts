import "server-only";
import { z } from "zod";

/** Variáveis SECRETAS. Este módulo quebra o build se for importado no cliente. */
const serverSchema = z.object({
  SUPABASE_SECRET_KEY: z.string().min(20),
});

export function serverEnv() {
  const r = serverSchema.safeParse({ SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY });
  if (!r.success) {
    throw new Error("SUPABASE_SECRET_KEY ausente. Preencha o .env.local (servidor) ou as variáveis da Vercel.");
  }
  return r.data;
}
