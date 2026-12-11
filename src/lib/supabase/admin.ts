import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import type { Database } from "@/types/database";
import { fetchResiliente } from "./fetch-resiliente";

/**
 * Cliente com a chave SECRETA: ignora o RLS. Use só em código de servidor que
 * precisa agir fora do escopo do usuário (webhook do Asaas, painel do admin, seed).
 * Nunca passe dados vindos do cliente sem validar e sem checar permissão antes.
 */
export function createAdminClient() {
  return createClient<Database>(publicEnv().NEXT_PUBLIC_SUPABASE_URL, serverEnv().SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchResiliente() },
  });
}
