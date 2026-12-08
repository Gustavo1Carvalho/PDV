/**
 * Regras para todas as funções do banco (depois de todas as migrations).
 *
 * O Supabase recusa UPDATE/DELETE sem WHERE vindo da API ("UPDATE requires a
 * WHERE clause", extensão safeupdate). O PGlite dos testes não tem essa trava,
 * então um UPDATE sem WHERE passaria aqui e falharia de verdade. Este teste
 * procura esse erro em todas as funções do schema public.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { criarBanco, type Db } from "./db";

let db: Db;

beforeAll(async () => {
  db = await criarBanco();
}, 60_000);

/** Tira comentários e textos entre aspas, para não confundir com SQL. */
function limpar(src: string): string {
  return src
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/'(?:[^']|'')*'/g, "''");
}

describe("funções do banco", () => {
  it("nenhum UPDATE ou DELETE sem WHERE (o Supabase recusaria)", async () => {
    const { rows } = await db.query<{ nome: string; src: string }>(
      "select p.proname as nome, p.prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prolang = (select oid from pg_language where lanname = 'plpgsql')",
    );
    expect(rows.length).toBeGreaterThan(20);
    const semWhere: string[] = [];
    for (const { nome, src } of rows) {
      for (const comando of limpar(src).split(";")) {
        if (/\b(update|delete\s+from)\s+(public\.)?\w+/i.test(comando) && !/\bdo\s+update\b/i.test(comando) && !/\bwhere\b/i.test(comando)) {
          semWhere.push(`${nome}: ${comando.trim().replace(/\s+/g, " ").slice(0, 100)}`);
        }
      }
    }
    expect(semWhere).toEqual([]);
  });
});
