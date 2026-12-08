/**
 * Relatório do mês (4A). Cada número do relatório é conferido com uma conta
 * independente feita direto nas tabelas: totais, lucro (custo gravado na
 * venda), formas, dias, pessoas, fiado, cancelamentos e a comparação justa
 * com o mês anterior (mesmo pedaço do mês, quando o mês está em andamento).
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let ana: string; // dona
let gil: string; // gerente
let olivia: string; // operadora
let mercado: string;
let arroz: string;
let custoArroz: number;
let maria: string; // cliente

type Linha = Record<string, unknown>;
type Relatorio = {
  mes: string;
  em_andamento: boolean;
  dias: number;
  ate_dia: number;
  primeiro_mes: string;
  resumo: { vendas: number; total: number; subtotal: number; descontos: number; taxas: number; custo: number; lucro: number; canceladas: number; total_cancelado: number };
  anterior: { mes: string; ate: string; inteiro: boolean; dias: number | null; vendas: number; total: number; descontos: number; lucro: number; canceladas: number; total_cancelado: number };
  por_dia: { dia: number; vendas: number; total: number }[];
  anterior_por_dia: { dia: number; total: number }[];
  por_forma: Record<string, number>;
  produtos_valor: { nome: string; quantidade: number; total: number; lucro: number }[];
  produtos_quantidade: { nome: string; unidade: string; quantidade: number }[];
  operadores: { nome: string; vendas: number; total: number }[];
  fiado: { vendido: number; recebido: number; recebimentos: number; em_aberto: number; clientes_devendo: number };
  cancelamentos: { numero: number; motivo: string; por: string; total: number; dinheiro: boolean; tardio: boolean }[];
  cancel_motivos: { motivo: string; vendas: number; total: number }[];
  cancel_por: { nome: string; vendas: number; total: number }[];
  funcionarios: { nome: string; vendas: number; total: number }[];
  sem_funcionario: { vendas: number; total: number };
};

const valor = async <T = unknown>(user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => Object.values((await tx.query<Linha>(sql, params)).rows[0] ?? {})[0] as T);
const vender = (user: string, qtd: number, extra: Record<string, unknown> = {}, forma = "pix") =>
  valor<{ venda_id: string; numero: number }>(user, "select public.finalizar_venda($1::jsonb)", [
    JSON.stringify({
      loja_id: mercado,
      chave: randomUUID(),
      itens: [{ produto_id: arroz, quantidade: String(qtd) }],
      pagamentos: [{ forma, valor_centavos: 2790 * qtd - Number(extra.desconto_centavos ?? 0) }],
      ...extra,
    }),
  ]);
const relatorio = (user: string, mes: string) => valor<Relatorio>(user, "select public.relatorio_mes($1, $2::date)", [mercado, `${mes}-01`]);
const mover = (vendaId: string, sql: string) => db.query(`update public.vendas set created_at = ${sql} where id = $1`, [vendaId]);

/** Início do mês (fuso de São Paulo) com deslocamento em meses, como Date. */
async function inicioMes(deslocamento: number) {
  const { rows } = await db.query<{ t: Date }>(
    `select ((date_trunc('month', now() at time zone 'America/Sao_Paulo') + ($1 || ' month')::interval) at time zone 'America/Sao_Paulo') as t`,
    [String(deslocamento)],
  );
  return new Date(rows[0].t);
}
const mesTexto = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(d);

/** Conta independente das vendas concluídas num intervalo. */
async function contar(ini: Date, fim: Date) {
  const { rows } = await db.query<{ vendas: number; total: number; subtotal: number; descontos: number; custo: number }>(
    `select count(*)::int as vendas, coalesce(sum(v.total_centavos), 0)::int as total,
            coalesce(sum(v.subtotal_centavos), 0)::int as subtotal, coalesce(sum(v.desconto_centavos), 0)::int as descontos,
            coalesce((select sum(round(i.quantidade * c.custo_unitario_centavos))::int
                        from public.venda_itens i join public.venda_item_custos c on c.item_id = i.id
                        join public.vendas x on x.id = i.venda_id
                       where x.loja_id = $1 and x.status = 'concluida' and x.created_at >= $2 and x.created_at < $3), 0) as custo
       from public.vendas v
      where v.loja_id = $1 and v.status = 'concluida' and v.created_at >= $2 and v.created_at < $3`,
    [mercado, ini, fim],
  );
  return rows[0];
}

let mesAtual: string;
let mesAnterior: string;

beforeAll(async () => {
  db = await criarBanco();
  [ana, gil, olivia] = await Promise.all(["ana", "gil", "olivia"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)));
  mercado = await valor<string>(ana, "select public.criar_loja('Mercadinho', 'comercio')");
  await comoAdmin(db, (tx) => tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'gerente'), ($1, $3, 'operador')", [mercado, gil, olivia]));
  const p = (
    await db.query<{ id: string; custo: number }>(
      "select p.id, c.custo_centavos::int as custo from public.produtos p join public.produto_custos c on c.produto_id = p.id where p.loja_id = $1 and p.nome = 'Arroz branco tipo 1 5 kg'",
      [mercado],
    )
  ).rows[0];
  arroz = p.id;
  custoArroz = p.custo;
  maria = await valor<string>(ana, "select public.salvar_cliente($1::jsonb)", [JSON.stringify({ loja_id: mercado, nome: "Maria Fiado" })]);
  await valor(olivia, "select public.abrir_caixa($1, 10000)", [mercado]);
  await valor(ana, "select public.abrir_caixa($1, 10000)", [mercado]);

  const ini = await inicioMes(0);
  const iniAnt = await inicioMes(-1);
  mesAtual = mesTexto(ini);
  mesAnterior = mesTexto(iniAnt);

  // Este mês: 2 vendas da Olívia (Pix), 1 da Ana com desconto (dinheiro), 1 a prazo, 1 cancelada.
  await vender(olivia, 2);
  await vender(olivia, 1, {}, "credito");
  await vender(ana, 3, { desconto_centavos: 370 }, "dinheiro");
  await vender(olivia, 1, { cliente_id: maria }, "prazo");
  const cancelada = await vender(olivia, 4);
  await valor(ana, "select public.cancelar_venda($1, 'Cliente desistiu', true)", [cancelada.venda_id]);
  // Venda em dinheiro cancelada pelo Gil 45 minutos depois (o relatório destaca).
  const tardia = await vender(olivia, 2, {}, "dinheiro");
  await valor(gil, "select public.cancelar_venda($1, 'Erro de digitação', true)", [tardia.venda_id]);
  await db.query("update public.vendas set cancelada_em = created_at + interval '45 minutes' where id = $1", [tardia.venda_id]);
  // Fronteira do mês no fuso de São Paulo: 30 min DEPOIS do início conta no dia 1; 30 min ANTES é do mês anterior.
  await mover((await vender(ana, 1)).venda_id, `'${new Date(ini.getTime() + 30 * 6e4).toISOString()}'`);
  await mover((await vender(ana, 1)).venda_id, `'${new Date(ini.getTime() - 30 * 6e4).toISOString()}'`);
  // Mês anterior: logo no começo (sempre dentro do pedaço comparável) e no dia 28 (fora, enquanto este mês não passar do dia 28).
  await mover((await vender(ana, 2)).venda_id, `'${new Date(iniAnt.getTime() + 3 * 36e5).toISOString()}'`);
  await mover((await vender(ana, 5)).venda_id, `'${new Date(iniAnt.getTime() + 27 * 864e5 + 36e5).toISOString()}'`);
  // Fiado: Maria paga R$ 10,00 agora.
  await valor(olivia, "select public.receber_cliente($1::jsonb)", [JSON.stringify({ loja_id: mercado, cliente_id: maria, forma: "pix", valor_centavos: 1000, chave: randomUUID() })]);
}, 60_000);

describe("relatório do mês", () => {
  it("só gerente e dono; mês futuro não existe", async () => {
    expect(await deveFalhar(relatorio(olivia, mesAtual))).toMatch(/Só gerente ou dono/);
    expect(await deveFalhar(valor(olivia, "select public.vendas_do_mes($1, $2::date)", [mercado, `${mesAtual}-01`]))).toMatch(/Só gerente ou dono/);
    expect((await relatorio(gil, mesAtual)).mes).toBe(mesAtual);
    const futuro = mesTexto(await inicioMes(2));
    expect(await deveFalhar(relatorio(ana, futuro))).toMatch(/ainda não começou/);
  });

  it("mês em andamento: totais, lucro e cancelamentos conferem com a conta direta nas tabelas", async () => {
    const r = await relatorio(ana, mesAtual);
    const ini = await inicioMes(0);
    const c = await contar(ini, new Date(Date.now() + 6e4));
    expect(r.em_andamento).toBe(true);
    expect(r.resumo).toMatchObject({ vendas: c.vendas, total: c.total, subtotal: c.subtotal, descontos: 370, custo: c.custo, canceladas: 2, total_cancelado: 2790 * 6 });
    expect(r.resumo.vendas).toBe(5); // Olívia 2 (uma de 2 pacotes, outra de 1), Ana com desconto, a prazo e a do dia 1; a cancelada não conta
    expect(r.resumo.lucro).toBe(c.subtotal - c.descontos - c.custo);
    // custo gravado na venda: 8 pacotes de arroz no mês (2 + 1 + 3 + 1 + 1)
    expect(r.resumo.custo).toBe(8 * custoArroz);
    expect(r.cancelamentos).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ motivo: "Cliente desistiu", por: "ana", total: 2790 * 4, dinheiro: false, tardio: false }),
        expect.objectContaining({ motivo: "Erro de digitação", por: "gil", total: 2790 * 2, dinheiro: true, tardio: true }),
      ]),
    );
    expect(r.cancelamentos).toHaveLength(2);
    // resumos por motivo e por quem cancelou somam o total cancelado
    expect(r.cancel_motivos).toEqual([
      { motivo: "Cliente desistiu", vendas: 1, total: 2790 * 4 },
      { motivo: "Erro de digitação", vendas: 1, total: 2790 * 2 },
    ]);
    expect(r.cancel_por.map((p) => [p.nome, p.vendas, p.total]).sort()).toEqual([
      ["ana", 1, 2790 * 4],
      ["gil", 1, 2790 * 2],
    ]);
  });

  it("dias, formas e pessoas somam o total do mês", async () => {
    const r = await relatorio(ana, mesAtual);
    const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    expect(r.por_dia).toHaveLength(r.ate_dia);
    expect(soma(r.por_dia.map((d) => d.total))).toBe(r.resumo.total);
    expect(r.por_dia[0].vendas).toBeGreaterThanOrEqual(1); // a venda de 00:30 do dia 1
    expect(soma(Object.values(r.por_forma).map(Number))).toBe(r.resumo.total);
    expect(r.por_forma).toMatchObject({ pix: 2790 * 2 + 2790, credito: 2790, dinheiro: 2790 * 3 - 370, prazo: 2790 });
    expect(soma(r.operadores.map((o) => o.total))).toBe(r.resumo.total);
    expect(r.operadores.map((o) => o.nome).sort()).toEqual(["ana", "olivia"]);
    // sem vendedor/frentista marcado: entra na linha "Sem frentista", e a soma fecha
    expect(soma(r.funcionarios.map((f) => f.total)) + r.sem_funcionario.total).toBe(r.resumo.total);
    expect(r.sem_funcionario).toEqual({ vendas: r.resumo.vendas, total: r.resumo.total });
    expect(r.produtos_valor[0]).toMatchObject({ nome: "Arroz branco tipo 1 5 kg", quantidade: 8, total: 2790 * 8 });
    expect(r.produtos_quantidade[0]).toMatchObject({ nome: "Arroz branco tipo 1 5 kg", unidade: "UN", quantidade: 8 });
    expect(r.fiado).toMatchObject({ vendido: 2790, recebido: 1000, recebimentos: 1, em_aberto: 1790, clientes_devendo: 1 });
  });

  it("comparação: mês em andamento usa o mesmo pedaço do mês anterior; mês fechado usa o anterior inteiro", async () => {
    const r = await relatorio(ana, mesAtual);
    const ini = await inicioMes(0);
    const iniAnt = await inicioMes(-1);
    const ate = new Date(Math.min(ini.getTime(), iniAnt.getTime() + (Date.now() - ini.getTime())));
    const c = await contar(iniAnt, ate);
    expect(r.anterior).toMatchObject({ mes: mesAnterior, inteiro: false, dias: null, vendas: c.vendas, total: c.total, lucro: c.subtotal - c.descontos - c.custo });
    // o acumulado do mês anterior vem inteiro (todas as vendas dele)
    const inteiro = await contar(iniAnt, ini);
    expect(r.anterior_por_dia.reduce((s, d) => s + d.total, 0)).toBe(inteiro.total);
    expect(inteiro.vendas).toBe(3); // começo do mês, dia 28 e a das 23:30 do último dia

    const passado = await relatorio(ana, mesAnterior);
    expect(passado).toMatchObject({ em_andamento: false, ate_dia: passado.dias });
    expect(passado.resumo).toMatchObject({ vendas: 3, total: inteiro.total });
    expect(passado.anterior).toMatchObject({ inteiro: true, vendas: 0 });
    // quantos dias teve o mês antes do anterior (para a média por dia)
    expect(passado.anterior.dias).toBe(new Date(Date.UTC(Number(mesAnterior.slice(0, 4)), Number(mesAnterior.slice(5, 7)) - 1, 0)).getUTCDate());
    expect(passado.primeiro_mes).toBe(mesAnterior);
  });

  it("planilha: uma linha por venda do mês, com pagamentos e o motivo do cancelamento", async () => {
    const linhas = await valor<Linha[]>(ana, "select public.vendas_do_mes($1, $2::date)", [mercado, `${mesAtual}-01`]);
    expect(linhas).toHaveLength(7); // 5 concluídas + 2 canceladas
    expect(linhas.find((l) => l.motivo_cancelamento === "Cliente desistiu")).toMatchObject({ motivo_cancelamento: "Cliente desistiu", total: 2790 * 4 });
    expect(linhas.find((l) => l.cliente === "Maria Fiado")).toMatchObject({ pagamentos: [{ forma: "prazo", valor: 2790 }] });
    expect(linhas.map((l) => l.numero)).toEqual([...linhas.map((l) => l.numero)].sort((a, b) => Number(a) - Number(b)));
  });
});
