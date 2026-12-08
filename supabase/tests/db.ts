/**
 * Banco de teste em memória (PGlite = Postgres 17 em WASM), sem Docker.
 * Recria o mínimo do Supabase que as migrações usam: schema auth, auth.uid(),
 * papéis anon/authenticated/service_role e os privilégios padrão.
 */
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(__dirname, "..", "migrations");

const SUPABASE_STUB = /* sql */ `
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text unique,
    raw_user_meta_data jsonb not null default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public, auth to anon, authenticated, service_role;

  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export type Db = PGlite;

export async function criarBanco(): Promise<Db> {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  const arquivos = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
  for (const f of arquivos) {
    try {
      await db.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
    } catch (e) {
      throw new Error(`Falha na migração ${f}: ${(e as Error).message}`);
    }
  }
  return db;
}

/** Cria um usuário em auth.users (o trigger cria o perfil). */
export async function criarUsuario(db: Db, email: string, nome = email.split("@")[0]): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), $1, jsonb_build_object('nome', $2::text)) returning id`,
    [email, nome],
  );
  return rows[0].id;
}

/**
 * Executa `fn` como o usuário informado (papel authenticated + JWT sub),
 * ou como anon quando userId é null. Tudo dentro de uma transação.
 */
export async function como<T>(db: Db, userId: string | null, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec(userId ? "set local role authenticated" : "set local role anon");
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
    return fn(tx);
  });
}

/** Espera que a operação falhe (erro de permissão/RLS/check). Retorna a mensagem. */
export async function deveFalhar(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("Era esperado um erro, mas a operação foi aceita.");
}

/** Preparação de teste como administrador do banco (ignora RLS e permissões). */
export async function comoAdmin<T>(db: Db, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(fn);
}

/**
 * Cria uma loja com `dono` como dono (como o painel do administrador / scripts
 * com a chave de serviço fazem). Sem assinatura: loja liberada, sem cobrança.
 */
export async function criarLoja(db: Db, dono: string, nome: string, segmento: string, cnpj?: string, telefone?: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>("select public._criar_loja($1, $2, $3::public.segmento, $4, $5) as id", [
    dono,
    nome,
    segmento,
    cnpj ?? null,
    telefone ?? null,
  ]);
  return rows[0].id;
}
