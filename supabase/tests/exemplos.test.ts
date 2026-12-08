/**
 * Produtos de exemplo: loja cadastrada pelo administrador nasce sem eles (a
 * não ser que peça); quando usados, ficam marcados e o dono ou gerente apaga
 * de uma vez os que nunca foram vendidos. Posto: combustíveis com tanque e
 * bico sempre (são a estrutura do posto).
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarLoja, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let ana: string; // dona
let gil: string; // gerente
let olivia: string; // operadora
let bruno: string; // outra loja
let adm: string; // administrador do Balcão PDV
let mercado: string;
const planos: Record<string, string> = {};

type Linha = Record<string, unknown>;
const valor = async <T = unknown>(user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => Object.values((await tx.query<Linha>(sql, params)).rows[0] ?? {})[0] as T);
const sql = async <T = Linha>(q: string, params: unknown[] = []) => (await db.query<T>(q, params)).rows;
const apagar = (user: string, loja = mercado) => valor<{ apagados: number; mantidos: number }>(user, "select public.apagar_produtos_exemplo($1)", [loja]);
const contar = async (loja: string) =>
  (
    await sql<{ total: number; exemplo: number; combustivel: number; categorias: number; cat_exemplo: number; tanques: number; bicos: number }>(
      `select (select count(*)::int from public.produtos where loja_id = $1) as total,
              (select count(*)::int from public.produtos where loja_id = $1 and exemplo) as exemplo,
              (select count(*)::int from public.produtos where loja_id = $1 and combustivel) as combustivel,
              (select count(*)::int from public.categorias where loja_id = $1) as categorias,
              (select count(*)::int from public.categorias where loja_id = $1 and exemplo) as cat_exemplo,
              (select count(*)::int from public.tanques where loja_id = $1) as tanques,
              (select count(*)::int from public.bicos where loja_id = $1) as bicos`,
      [loja],
    )
  )[0];
const cadastrar = (extra: Record<string, unknown>) =>
  valor<{ loja_id: string }>(adm, "select public.admin_cadastrar_loja($1::jsonb)", [
    JSON.stringify({
      nome: "Loja Nova",
      segmento: "comercio",
      dono_nome: "Rita Souza",
      dono_email: "rita@exemplo.com",
      dono_whatsapp: "11987654321",
      dono_documento: "52998224725",
      plano_id: planos.Essencial,
      dia_vencimento: 10,
      ...extra,
    }),
  ]);

beforeAll(async () => {
  db = await criarBanco();
  [ana, gil, olivia, bruno, adm] = await Promise.all(["ana", "gil", "olivia", "bruno", "adm"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)));
  mercado = await criarLoja(db, ana, "Mercadinho", "comercio");
  await criarLoja(db, bruno, "Loja do Bruno", "comercio");
  await comoAdmin(db, async (tx) => {
    await tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'gerente'), ($1, $3, 'operador')", [mercado, gil, olivia]);
    await tx.query("insert into public.saas_admins (user_id) values ($1)", [adm]);
  });
  for (const p of await sql<{ id: string; nome: string }>("select id, nome from public.planos")) planos[p.nome] = p.id;
  await db.query("update public.produtos set estoque = 50, estoque_contado_em = now() where loja_id = $1", [mercado]);
}, 60_000);

describe("produtos de exemplo", () => {
  it("loja criada com exemplos: todos marcados (produtos e categorias)", async () => {
    const c = await contar(mercado);
    expect(c).toMatchObject({ total: 17, exemplo: 17, combustivel: 0 });
    expect(c.cat_exemplo).toBe(c.categorias);
  });

  it("só dono e gerente apagam; os já vendidos ficam e perdem a marca", async () => {
    const [arroz] = await sql<{ id: string; categoria_id: string }>("select id, categoria_id from public.produtos where loja_id = $1 and nome = 'Arroz branco tipo 1 5 kg'", [mercado]);
    await valor(ana, "select public.abrir_caixa($1, 10000)", [mercado]);
    await valor(ana, "select public.finalizar_venda($1::jsonb)", [
      JSON.stringify({
        chave: randomUUID(),
        loja_id: mercado,
        itens: [{ produto_id: arroz.id, quantidade: "1" }],
        pagamentos: [{ forma: "dinheiro", valor_centavos: 2790, recebido_centavos: 2790 }],
      }),
    ]);

    expect(await deveFalhar(apagar(olivia))).toMatch(/Só gerente ou dono/);
    expect(await deveFalhar(apagar(bruno))).toMatch(/não tem acesso/);
    expect(await apagar(gil)).toEqual({ apagados: 16, mantidos: 1 });

    const restantes = await sql("select nome, exemplo from public.produtos where loja_id = $1", [mercado]);
    expect(restantes).toEqual([{ nome: "Arroz branco tipo 1 5 kg", exemplo: false }]);
    // só a categoria do arroz fica (sem a marca); as outras de exemplo, vazias, somem
    expect(await sql("select id, exemplo from public.categorias where loja_id = $1", [mercado])).toEqual([{ id: arroz.categoria_id, exemplo: false }]);
    // de novo: nada a apagar
    expect(await apagar(ana)).toEqual({ apagados: 0, mantidos: 0 });
  });

  it("cadastro pelo administrador: sem pedir, nasce sem produtos", async () => {
    const r = await cadastrar({ nome: "Mercadinho Vazio" });
    expect(await contar(r.loja_id)).toMatchObject({ total: 0, categorias: 0 });
    const [h] = await sql<{ d: Linha }>("select detalhes as d from public.assinatura_historico where loja_id = $1 and acao = 'cadastro'", [r.loja_id]);
    expect(h.d.exemplos).toBe(false);
  });

  it("cadastro pelo administrador pedindo exemplos: catálogo marcado", async () => {
    const r = await cadastrar({ nome: "Mercadinho Exemplo", exemplos: true });
    expect(await contar(r.loja_id)).toMatchObject({ total: 17, exemplo: 17 });
  });

  it("posto sem exemplos: só os combustíveis, com tanque e bico, sem a marca", async () => {
    const r = await cadastrar({ nome: "Posto Novo", segmento: "posto", plano_id: planos.Posto });
    expect(await contar(r.loja_id)).toMatchObject({ total: 4, exemplo: 0, combustivel: 4, tanques: 4, bicos: 4, cat_exemplo: 0 });
  });

  it("posto com exemplos: conveniência marcada; combustíveis nunca são exemplo", async () => {
    const r = await cadastrar({ nome: "Posto Exemplo", segmento: "posto", plano_id: planos.Posto, exemplos: true });
    const c = await contar(r.loja_id);
    expect(c.combustivel).toBe(4);
    expect(c.exemplo).toBe(c.total - 4);
    expect(c.exemplo).toBeGreaterThan(0);
    expect(c.tanques).toBe(4);
  });
});
