/**
 * Criar a conta pelo link do convite liga a loja na hora: o servidor chama
 * _aceitar_convite(token, conta nova) antes de o e-mail ser confirmado. Só o
 * servidor (service_role) chama; quem tem conta continua com aceitar_convite.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let adm: string;
let nova: string; // conta recém-criada pelo link (ainda sem confirmar o e-mail)
let ana: string; // já tinha conta
let gil: string;
let plano: string;
let n = 0;

const valor = async <T = unknown>(user: string | null, q: string, params: unknown[] = []) =>
  como(db, user, async (tx) => Object.values((await tx.query<Record<string, unknown>>(q, params)).rows[0] ?? {})[0] as T);
const servidor = async <T = unknown>(q: string, params: unknown[] = []) =>
  db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    return Object.values((await tx.query<Record<string, unknown>>(q, params)).rows[0] ?? {})[0] as T;
  });

async function lojaComLink() {
  n += 1;
  return valor<{ loja_id: string; token: string }>(adm, "select public.admin_cadastrar_loja($1::jsonb)", [
    JSON.stringify({ nome: `Loja Link ${n}`, segmento: "comercio", dono_nome: "Bia Dona", dono_email: "bia@exemplo.com", dono_whatsapp: "11987654321", dono_documento: "52998224725", plano_id: plano, dia_vencimento: 10 }),
  ]);
}

beforeAll(async () => {
  db = await criarBanco();
  [adm, nova, ana, gil] = await Promise.all(["adm", "nova", "ana", "gil"].map((x) => criarUsuario(db, `${x}@exemplo.com`, x)));
  await comoAdmin(db, (tx) => tx.query("insert into public.saas_admins (user_id) values ($1)", [adm]));
  plano = (await db.query<{ id: string }>("select id from public.planos where nome = 'Essencial'")).rows[0].id;
}, 60_000);

describe("conta criada pelo link do dono", () => {
  it("só o servidor liga a loja a uma conta pelo id", async () => {
    const { token } = await lojaComLink();
    expect(await deveFalhar(valor(gil, "select public._aceitar_convite($1, $2)", [token, gil]))).toMatch(/permission denied/);
    expect(await deveFalhar(valor(null, "select public._aceitar_convite($1, $2)", [token, gil]))).toMatch(/permission denied/);
  });

  it("a loja fica ligada à conta nova na hora (antes de confirmar o e-mail)", async () => {
    const { loja_id, token } = await lojaComLink();
    expect(await servidor("select public._aceitar_convite($1, $2)", [token, nova])).toBe(loja_id);

    const membro = (await db.query<{ papel: string; ativo: boolean }>("select papel::text, ativo from public.membros where loja_id = $1 and user_id = $2", [loja_id, nova])).rows[0];
    expect(membro).toEqual({ papel: "dono", ativo: true });
    const convite = (await db.query<{ aceito_por: string }>("select aceito_por from public.convites where loja_id = $1", [loja_id])).rows[0];
    expect(convite.aceito_por).toBe(nova);
    const hist = (await db.query<{ n: number }>("select count(*)::int as n from public.assinatura_historico where loja_id = $1 and acao = 'dono_entrou'", [loja_id])).rows[0];
    expect(hist.n).toBe(1);
    // Ao entrar (depois de confirmar o e-mail), a conta já vê a loja.
    expect(await valor(nova, "select public.meu_papel($1)::text", [loja_id])).toBe("dono");

    // O link só vale uma vez.
    expect(await deveFalhar(servidor("select public._aceitar_convite($1, $2)", [token, gil]))).toMatch(/Este convite já foi usado/);
  });

  it("quem já tem conta continua aceitando logado; sem login, explica", async () => {
    const { loja_id, token } = await lojaComLink();
    expect(await deveFalhar(valor(null, "select public.aceitar_convite($1)", [token]))).toMatch(/permission denied|Entre ou crie sua conta/);
    expect(await valor(ana, "select public.aceitar_convite($1)", [token])).toBe(loja_id);
    expect(await deveFalhar(valor(gil, "select public.aceitar_convite($1)", [token]))).toMatch(/já foi usado/);
  });

  it("conta sem id é recusada com explicação", async () => {
    const { token } = await lojaComLink();
    expect(await deveFalhar(servidor("select public._aceitar_convite($1, null)", [token]))).toMatch(/Entre ou crie sua conta/);
  });
});
