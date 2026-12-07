/**
 * Painel de hoje: "Vendido hoje" sempre confere com a soma, caixa por caixa,
 * das vendas de hoje. O cartão "Caixas de hoje" traz os abertos E os fechados
 * hoje, então a soma do próprio cartão é sempre o total do dia — inclusive com
 * um caixa da manhã já fechado e um caixa esquecido aberto desde ontem.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarUsuario, type Db } from "./db";

let db: Db;
let ana: string; // dona
let olivia: string; // operadora (turno da manhã, já fechado)
let carlos: string; // operador (caixa esquecido desde ontem)
let duda: string; // operadora (caixa só de ontem)
let mercado: string;
let arroz: string;
let caixaAntigo: string; // carlos, aberto desde ontem
let caixaManha: string; // olívia, aberto e fechado hoje, com vendas
let caixaVazio: string; // olívia, aberto e fechado hoje, sem vendas
let caixaAna: string; // ana, aberto hoje
let caixaOntem: string; // duda, aberto e fechado ontem

type CaixaHoje = {
  caixa_id: string;
  numero: number;
  aberto: boolean;
  aberto_em: string;
  fechado_em: string | null;
  operador: string;
  dia_anterior: boolean;
  vendas_hoje: number;
  total_hoje: number;
  vendas: number;
  total: number;
};
type Painel = { escopo: string; vendas: number; total: number; caixas_hoje: CaixaHoje[] };

const valor = async <T = unknown>(user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => Object.values((await tx.query<Record<string, unknown>>(sql, params)).rows[0] ?? {})[0] as T);
const vender = (user: string, qtd: number) =>
  valor<{ venda_id: string }>(user, "select public.finalizar_venda($1::jsonb)", [
    JSON.stringify({ loja_id: mercado, chave: randomUUID(), itens: [{ produto_id: arroz, quantidade: String(qtd) }], pagamentos: [{ forma: "pix", valor_centavos: 2790 * qtd }] }),
  ]);
/** Move uma venda para ontem (preparação direta, como administrador). */
const paraOntem = (vendaId: string) => db.query("update public.vendas set created_at = now() - interval '1 day' where id = $1", [vendaId]);
const painel = (user: string) => valor<Painel>(user, "select public.painel_hoje($1)", [mercado]);
const somaCartao = (p: Painel) => p.caixas_hoje.reduce((s, c) => s + Number(c.total_hoje), 0);

/** Conta independente: vendas de hoje (fuso de São Paulo) somadas por caixa. */
async function hojePorCaixa(operador?: string) {
  const { rows } = await db.query<{ caixa_id: string; vendas: number; total: number }>(
    `select caixa_id, count(*)::int as vendas, sum(total_centavos)::int as total
       from public.vendas
      where loja_id = $1 and status = 'concluida'
        and created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
        and ($2::uuid is null or operador_id = $2::uuid)
      group by caixa_id`,
    [mercado, operador ?? null],
  );
  return rows;
}

beforeAll(async () => {
  db = await criarBanco();
  [ana, olivia, carlos, duda] = await Promise.all(["ana", "olivia", "carlos", "duda"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)));
  mercado = await valor<string>(ana, "select public.criar_loja('Mercadinho', 'comercio')");
  await comoAdmin(db, (tx) =>
    tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'operador'), ($1, $3, 'operador'), ($1, $4, 'operador')", [
      mercado,
      olivia,
      carlos,
      duda,
    ]),
  );
  arroz = (await db.query<{ id: string }>("select id from public.produtos where loja_id = $1 and nome = 'Arroz branco tipo 1 5 kg'", [mercado])).rows[0].id;

  // Duda: caixa só de ontem (abriu, vendeu e fechou ontem). Não é "de hoje".
  caixaOntem = await valor<string>(duda, "select public.abrir_caixa($1, 10000)", [mercado]);
  await paraOntem((await vender(duda, 5)).venda_id);
  await valor(duda, "select public.fechar_caixa($1, 10000)", [caixaOntem]);
  await db.query("update public.caixas set aberto_em = now() - interval '1 day 8 hours', fechado_em = now() - interval '1 day' where id = $1", [caixaOntem]);

  // Carlos: caixa esquecido aberto desde ontem, com 2 vendas de ontem e 1 de hoje.
  caixaAntigo = await valor<string>(carlos, "select public.abrir_caixa($1, 10000)", [mercado]);
  await db.query("update public.caixas set aberto_em = now() - interval '1 day 2 hours' where id = $1", [caixaAntigo]);
  await paraOntem((await vender(carlos, 1)).venda_id);
  await paraOntem((await vender(carlos, 2)).venda_id);
  await vender(carlos, 1); // hoje

  // Olívia: turno da manhã com 2 vendas, fechado; depois abre e fecha um sem vendas.
  caixaManha = await valor<string>(olivia, "select public.abrir_caixa($1, 5000)", [mercado]);
  await vender(olivia, 1);
  await vender(olivia, 3);
  await valor(olivia, "select public.fechar_caixa($1, 5000)", [caixaManha]);
  caixaVazio = await valor<string>(olivia, "select public.abrir_caixa($1, 5000)", [mercado]);
  await valor(olivia, "select public.fechar_caixa($1, 5000)", [caixaVazio]);

  // Ana: caixa de hoje, aberto, 1 venda.
  caixaAna = await valor<string>(ana, "select public.abrir_caixa($1, 0)", [mercado]);
  await vender(ana, 2);
}, 60_000);

describe("painel de hoje confere com os caixas", () => {
  it("Vendido hoje = soma do cartão \"Caixas de hoje\" (abertos + fechados hoje)", async () => {
    const p = await painel(ana);
    const porCaixa = await hojePorCaixa();
    expect(p.escopo).toBe("loja");
    expect(p.total).toBe(porCaixa.reduce((s, c) => s + c.total, 0));
    expect(p.vendas).toBe(porCaixa.reduce((s, c) => s + c.vendas, 0));
    expect(p.total).toBe(2790 * (1 + 1 + 3 + 2)); // carlos hoje + olívia + ana; as vendas de ontem não entram

    // A soma do PRÓPRIO cartão bate com "Vendido hoje", sem conta à parte.
    expect(somaCartao(p)).toBe(p.total);
    expect(p.caixas_hoje.reduce((s, c) => s + c.vendas_hoje, 0)).toBe(p.vendas);

    // Todo caixa que vendeu hoje está no cartão, com o mesmo valor da conta independente.
    for (const conta of porCaixa) {
      const c = p.caixas_hoje.find((x) => x.caixa_id === conta.caixa_id);
      expect(c, `caixa ${conta.caixa_id} vendeu hoje e não está no cartão`).toBeDefined();
      expect(c).toMatchObject({ total_hoje: conta.total, vendas_hoje: conta.vendas });
    }
  });

  it("o caixa da manhã já fechado aparece como fechado, com a hora; abertos vêm primeiro", async () => {
    const p = await painel(ana);
    expect(p.caixas_hoje.map((c) => c.caixa_id)).toEqual([caixaAntigo, caixaAna, caixaManha, caixaVazio]);
    expect(p.caixas_hoje.map((c) => c.aberto)).toEqual([true, true, false, false]);

    const manha = p.caixas_hoje.find((c) => c.caixa_id === caixaManha)!;
    expect(manha).toMatchObject({ operador: "olivia", aberto: false, dia_anterior: false, vendas_hoje: 2, total_hoje: 2790 * 4 });
    expect(manha.fechado_em).not.toBeNull();
    // aberto e fechado hoje sem vendas: aparece com zero (a dona vê que houve o caixa)
    expect(p.caixas_hoje.find((c) => c.caixa_id === caixaVazio)).toMatchObject({ aberto: false, vendas_hoje: 0, total_hoje: 0 });
    // abertos não têm hora de fechamento
    expect(p.caixas_hoje.filter((c) => c.aberto).every((c) => c.fechado_em === null)).toBe(true);
  });

  it("caixa que abriu e fechou ontem não entra", async () => {
    const p = await painel(ana);
    expect(p.caixas_hoje.map((c) => c.caixa_id)).not.toContain(caixaOntem);
  });

  it("caixa aberto desde ontem vem marcado, com hoje e desde a abertura separados", async () => {
    const p = await painel(ana);
    const antigo = p.caixas_hoje.find((c) => c.caixa_id === caixaAntigo)!;
    expect(antigo).toMatchObject({ operador: "carlos", aberto: true, dia_anterior: true, vendas_hoje: 1, total_hoje: 2790, vendas: 3, total: 2790 * 4 });
    expect(p.caixas_hoje.filter((c) => c.dia_anterior)).toHaveLength(1);
  });

  it("operador vê só os próprios caixas de hoje (abertos e fechados), e a soma também confere", async () => {
    const c = await painel(carlos);
    expect(c.escopo).toBe("meu");
    expect(c.caixas_hoje.map((x) => x.caixa_id)).toEqual([caixaAntigo]);
    expect(somaCartao(c)).toBe(c.total);
    expect(c.total).toBe(2790);

    const o = await painel(olivia);
    expect(o.caixas_hoje.map((x) => x.caixa_id)).toEqual([caixaManha, caixaVazio]);
    expect(somaCartao(o)).toBe(o.total);
    expect(o.total).toBe((await hojePorCaixa(olivia)).reduce((s, x) => s + x.total, 0));
    expect(o.total).toBe(2790 * 4);
  });
});
