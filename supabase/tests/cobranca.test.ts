/**
 * 4E — cobrança do fiado: há quanto tempo cada cliente está sem pagar
 * (desde o último pagamento ou, se mais recente, desde a compra a prazo mais
 * antiga ainda em aberto), filtro "atrasados" (30+ dias), número no painel e
 * chave Pix da loja (só o dono grava).
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarLoja, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let ana: string; // dona
let gil: string; // gerente
let olivia: string; // operadora
let bruno: string; // outra loja
let mercado: string;
let arroz: string;

type Linha = Record<string, unknown>;
type LinhaCliente = { nome: string; saldo: number; dias_sem_pagar: number | null; sem_pagar_desde: string | null };
const valor = async <T = unknown>(user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => Object.values((await tx.query<Linha>(sql, params)).rows[0] ?? {})[0] as T);
const cliente = (nome: string, telefone: string | null = null) =>
  valor<string>(ana, "select public.salvar_cliente($1::jsonb)", [JSON.stringify({ loja_id: mercado, nome, telefone })]);
/** Compra a prazo de N arroz (R$ 27,90), feita há `dias` dias. */
async function fiado(c: string, qtd: number, dias: number) {
  const v = await valor<{ venda_id: string }>(olivia, "select public.finalizar_venda($1::jsonb)", [
    JSON.stringify({ chave: randomUUID(), loja_id: mercado, cliente_id: c, itens: [{ produto_id: arroz, quantidade: String(qtd) }], pagamentos: [{ forma: "prazo", valor_centavos: 2790 * qtd }] }),
  ]);
  await db.query("update public.vendas set created_at = now() - make_interval(days => $2) where id = $1", [v.venda_id, dias]);
}
/** Pagamento de R$ X feito há `dias` dias. */
async function pagar(c: string, centavos: number, dias: number) {
  const r = await valor<{ recebimento_id: string }>(olivia, "select public.receber_cliente($1::jsonb)", [
    JSON.stringify({ loja_id: mercado, chave: randomUUID(), cliente_id: c, forma: "pix", valor_centavos: centavos }),
  ]);
  await db.query("update public.recebimentos set created_at = now() - make_interval(days => $2) where id = $1", [r.recebimento_id, dias]);
}
const listar = (situacao: string, user = ana) =>
  valor<{ clientes: number; devendo: number; atrasados: number; linhas: LinhaCliente[] }>(user, "select public.listar_clientes($1, null, $2, 50, 0)", [mercado, situacao]);
const diaAtras = async (dias: number) => (await db.query<{ d: string }>("select (public._hoje_sp() - $1::int)::text as d", [dias])).rows[0].d;

beforeAll(async () => {
  db = await criarBanco();
  [ana, gil, olivia, bruno] = await Promise.all(["ana", "gil", "olivia", "bruno"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)));
  mercado = await criarLoja(db, ana, "Mercadinho", "comercio");
  await criarLoja(db, bruno, "Loja do Bruno", "comercio");
  await comoAdmin(db, (tx) => tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'gerente'), ($1, $3, 'operador')", [mercado, gil, olivia]));
  arroz = (await db.query<{ id: string }>("select id from public.produtos where loja_id = $1 and nome = 'Arroz branco tipo 1 5 kg'", [mercado])).rows[0].id;
  await db.query("update public.produtos set estoque = 500, estoque_contado_em = now() where loja_id = $1", [mercado]);
  await valor(olivia, "select public.abrir_caixa($1, 10000)", [mercado]);

  // Maria: nunca pagou; compras há 45 e 10 dias → 45 dias sem pagar.
  const maria = await cliente("Maria Nunca Pagou", "11987654321");
  await fiado(maria, 1, 45);
  await fiado(maria, 1, 10);
  // João: comprou há 60, pagou um pouco há 40 → 40 dias.
  const joao = await cliente("João Pagou Pouco");
  await fiado(joao, 2, 60);
  await pagar(joao, 1000, 40);
  // Rita: quitou tudo há 90 dias e voltou a comprar há 12 → 12 dias (não 90).
  const rita = await cliente("Rita Voltou");
  await fiado(rita, 1, 100);
  await pagar(rita, 2790, 90);
  await fiado(rita, 1, 12);
  // Lia: pagou parte há 5 dias → 5 dias.
  const lia = await cliente("Lia Em Dia");
  await fiado(lia, 2, 50);
  await pagar(lia, 2790, 5);
  // Téo: comprou há 50, quitou há 3 → sem dívida.
  const teo = await cliente("Téo Quitou");
  await fiado(teo, 1, 50);
  await pagar(teo, 2790, 3);
}, 60_000);

describe("dias sem pagar", () => {
  it("conta do último pagamento ou da compra em aberto mais antiga (a mais recente das duas)", async () => {
    const { linhas } = await listar("todos");
    const por = Object.fromEntries(linhas.map((l) => [l.nome, l]));
    expect(por["Maria Nunca Pagou"]).toMatchObject({ saldo: 5580, dias_sem_pagar: 45, sem_pagar_desde: await diaAtras(45) });
    expect(por["João Pagou Pouco"]).toMatchObject({ saldo: 4580, dias_sem_pagar: 40 });
    expect(por["Rita Voltou"]).toMatchObject({ saldo: 2790, dias_sem_pagar: 12 });
    expect(por["Lia Em Dia"]).toMatchObject({ saldo: 2790, dias_sem_pagar: 5 });
    expect(por["Téo Quitou"]).toMatchObject({ saldo: 0, dias_sem_pagar: null });
  });

  it("filtro atrasados: 30+ dias sem pagar, quem está há mais tempo primeiro", async () => {
    const r = await listar("atrasados");
    expect(r.linhas.map((l) => l.nome)).toEqual(["Maria Nunca Pagou", "João Pagou Pouco"]);
    expect(r.atrasados).toBe(2);
    expect((await listar("ativos")).atrasados).toBe(2);
    // o operador também vê a lista
    expect((await listar("atrasados", olivia)).linhas).toHaveLength(2);
  });

  it("painel: gerente e dono veem quantos e quanto; operador e outra loja não", async () => {
    expect(await valor(gil, "select public.fiado_atrasado($1)", [mercado])).toEqual({ clientes: 2, total: 5580 + 4580 });
    expect(await deveFalhar(valor(olivia, "select public.fiado_atrasado($1)", [mercado]))).toMatch(/Só gerente ou dono/);
    expect(await deveFalhar(valor(bruno, "select public.fiado_atrasado($1)", [mercado]))).toMatch(/não tem acesso/);
  });

  it("conta do cliente: dias sem pagar; outra loja não vê", async () => {
    const [{ id }] = (await db.query<{ id: string }>("select id from public.clientes where nome = 'Maria Nunca Pagou'")).rows;
    expect(await valor(olivia, "select public.fiado_cliente($1)", [id])).toEqual({ saldo: 5580, sem_pagar_desde: await diaAtras(45), dias_sem_pagar: 45 });
    expect(await deveFalhar(valor(bruno, "select public.fiado_cliente($1)", [id]))).toMatch(/não tem acesso/);
  });
});

describe("chave Pix da loja", () => {
  it("só o dono grava", async () => {
    await valor(ana, "update public.lojas set chave_pix = 'pix@mercadinho.com.br' where id = $1 returning chave_pix", [mercado]);
    expect((await db.query("select chave_pix from public.lojas where id = $1", [mercado])).rows[0]).toEqual({ chave_pix: "pix@mercadinho.com.br" });
    // gerente: a política só deixa o dono atualizar (nenhuma linha muda)
    expect(await valor(gil, "update public.lojas set chave_pix = 'outra' where id = $1 returning chave_pix", [mercado])).toBeUndefined();
    expect(await deveFalhar(valor(ana, "update public.lojas set chave_pix = 'ab' where id = $1", [mercado]))).toMatch(/check/);
  });
});
