import { z } from "zod";

/**
 * Variáveis públicas (vão para o navegador). Cada uma é referenciada de forma
 * estática para o Next.js conseguir embuti-las no bundle do cliente.
 */
const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  NEXT_PUBLIC_SITE_URL: z.url(),
});

export type PublicEnv = z.infer<typeof publicSchema>;

function lerPublico() {
  return publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  });
}

export function supabaseConfigurado(): boolean {
  return lerPublico().success;
}

export function publicEnv(): PublicEnv {
  const r = lerPublico();
  if (!r.success) {
    const faltando = r.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(
      `Variáveis de ambiente ausentes ou inválidas: ${faltando}. No computador: preencha o .env.local (veja .env.example) e reinicie. No site publicado: confira as variáveis no Netlify e publique de novo.`,
    );
  }
  return r.data;
}
