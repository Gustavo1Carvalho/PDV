import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";
import type { Database } from "@/types/database";
import { fetchResiliente } from "./fetch-resiliente";

/**
 * Cliente Supabase do servidor, agindo COMO o usuário logado (respeita o RLS).
 * Lê cookies, então só pode ser usado dentro de <Suspense>, Server Actions ou Route Handlers.
 */
export async function createClient() {
  // Tudo que usa o Supabase depende da sessão e roda na hora da requisição.
  // Sem isto, o Next tentaria pré-renderizar o "App Shell" com a sessão, e a
  // biblioteca de Auth lê o relógio (Date.now) para validar o token, o que o
  // Cache Components recusa ("blocking-prerender-current-time").
  await connection();
  const cookieStore = await cookies();
  const env = publicEnv();
  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    global: { fetch: fetchResiliente() },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(lista) {
        try {
          for (const { name, value, options } of lista) cookieStore.set(name, value, options);
        } catch {
          // Chamado de um Server Component: não dá para gravar cookie aqui.
          // Sem problema, o proxy renova a sessão na próxima requisição.
        }
      },
    },
  });
}
