/**
 * Vendas (3B): lista com filtros e cancelamento com motivo, quem e quando.
 * Regras: operador só cancela venda do próprio caixa aberto; gerente/dono
 * cancelam qualquer uma. Caixa fechado não muda; a devolução em dinheiro sai
 * do caixa aberto de quem cancela. Estoque e tanque voltam.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let ana: string; // dona
let gil: string; // gerente
let olivia: string; // operadora
let carlos: string; // operador
let bruno: string; // outra loja
let pedro: string; // dono do posto
let mercado: string;
let posto: string;
let arroz: string;
let feijao: string;

type Linha = Record<string, unknown>;
const valor = async <T = unknown>(user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => Object.values((await tx.query<Linha>(sql, params)).rows[0] ?? {})[0] as T);
const vender = (user: string, venda: Record<string, unknown>) =>
  valor<{ venda_id: string; numero: number }>(user, "select public.finalizar_venda($1::jsonb)", [JSON.stringify({ chave: randomUUID(), ...venda })]);
const venderArroz = (user: string, qtd: number, forma = "dinheiro") =>
  vender(user, {
    loja_id: mercado,
    itens: [{ produto_id: arroz, quantidade: String(qtd) }],
    pagamentos: [{ forma, valor_centavos: 2790 * qtd, ...(forma === "dinheiro" ? { recebido_centavos: 2790 * qtd } : {}) }],
  });
const cancelar = (user: string, venda: string, motivo = "Cliente desistiu", devolver = true) =>
  valor<Linha>(user, "select public.cancelar_venda($1, $2, $3)", [venda, motivo, devolver]);
const estoque = async (id: string) => Number((await db.query<{ e: string }>("select estoque as e from public.produtos where id = $1", [id])).rows[0].e);
const esperado = async (user: string, caixa: string) => Number((await valor<Linha>(user, "select public.resumo_caixa($1)", [caixa])).dinheiro_esperado);
const abrir = (user: string, loja: string, fundo: number) => valor<string>(user, "select public.abrir_caixa($1, $2)", [loja, fundo]);
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const listar = (user: string, filtros: Record<string, unknown> = {}) =>
  valor<{ vendas: number; total: number; canceladas: number; total_cancelado: number; tem_mais: boolean; linhas: Linha[] }>(
    user,
    "select public.listar_vendas($1, $2::date, $3::date, $4, $5::public.forma_pagamento, $6, $7::public.status_venda, $8, $9)",
    [mercado, filtros.de ?? hoje(), filtros.ate ?? hoje(), filtros.operador ?? null, filtros.forma ?? null, filtros.cliente ?? null, filtros.status ?? null, filtros.limite ?? 50, filtros.pagina ?? 0],
  );

beforeAll(async () => {
  db = await criarBanco();
  [ana, gil, olivia, carlos, bruno, pedro] = await Promise.all(["ana", "gil", "olivia", "carlos", "bruno", "pedro"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)));
  mercado = await valor<string>(ana, "select public.criar_loja('Mercadinho', 'comercio')");
  posto = await valor<string>(pedro, "select public.criar_loja('Posto', 'posto')");
  await valor(bruno, "select public.criar_loja('Loja do Bruno', 'comercio')");
  await comoAdmin(db, (tx) =>
    tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'gerente'), ($1, $3, 'operador'), ($1, $4, 'operador')", [mercado, gil, olivia, carlos]),
  );
  const produto = async (nome: string) => (await db.query<{ id: string }>("select id from public.produtos where loja_id = $1 and nome = $2", [mercado, nome])).rows[0].id;
  arroz = await produto("Arroz branco tipo 1 5 kg");
  feijao = await produto("Feijão carioca 1 kg");
  // preparação direta (administrador): estoque contado
  await db.query("update public.produtos set estoque = 50, estoque_contado_em = now() where loja_id = $1", [mercado]);
  await db.query("update public.tanques set estoque_litros = 5000, estoque_contado_em = now() where loja_id = $1", [posto]);
}, 60_000);

describe("cancelar venda", () => {
  it("operador cancela venda do próprio caixa aberto: estoque volta, esperado do caixa diminui, quem/quando/motivo ficam", async () => {
    const caixa = await abrir(olivia, mercado, 10000);
    const v = await venderArroz(olivia, 2);
    expect(await estoque(arroz)).toBe(48);
    expect(await esperado(olivia, caixa)).toBe(10000 + 5580);

    const r = await cancelar(olivia, v.venda_id, "Cliente desistiu da compra");
    expect(r).toMatchObject({ numero: v.numero, caixa_aberto: true, dinheiro: 5580, devolvido: 0 });
    expect(await estoque(arroz)).toBe(50);
    expect(await esperado(olivia, caixa)).toBe(10000); // o dinheiro volta ao cliente pela gaveta
    const resumo = await valor<Linha>(olivia, "select public.resumo_caixa($1)", [caixa]);
    expect(resumo).toMatchObject({ vendas: 0, total_vendido: 0, canceladas: { vendas: 1, total: 5580 } });

    const venda = (await db.query<Linha>("select status, cancelada_por, cancelada_em is not null as quando, motivo_cancelamento from public.vendas where id = $1", [v.venda_id])).rows[0];
    expect(venda).toEqual({ status: "cancelada", cancelada_por: olivia, quando: true, motivo_cancelamento: "Cliente desistiu da compra" });
  });

  it("não cancela duas vezes; motivo é obrigatório; outra loja não acessa", async () => {
    const v = await venderArroz(olivia, 1, "pix");
    expect(await deveFalhar(cancelar(olivia, v.venda_id, "  "))).toMatch(/Informe o motivo/);
    expect(await deveFalhar(cancelar(bruno, v.venda_id))).toMatch(/não tem acesso/);
    await cancelar(olivia, v.venda_id);
    expect(await deveFalhar(cancelar(gil, v.venda_id))).toMatch(/já foi cancelada/);
    expect(await estoque(arroz)).toBe(50); // voltou uma vez só
  });

  it("operador não cancela venda de outro operador nem de caixa fechado; gerente cancela", async () => {
    const caixaCarlos = await abrir(carlos, mercado, 0);
    const vCarlos = await venderArroz(carlos, 1, "pix");
    expect(await deveFalhar(cancelar(olivia, vCarlos.venda_id))).toMatch(/só pode cancelar vendas do seu caixa aberto/);

    await valor(carlos, "select public.fechar_caixa($1, 0)", [caixaCarlos]);
    expect(await deveFalhar(cancelar(carlos, vCarlos.venda_id))).toMatch(/só pode cancelar vendas do seu caixa aberto/);
    // Pix: nada a devolver em dinheiro; o gerente cancela mesmo sem caixa aberto
    expect(await cancelar(gil, vCarlos.venda_id, "Venda em duplicidade")).toMatchObject({ caixa_aberto: false, dinheiro: 0, devolvido: 0, outras_formas: { pix: 2790 } });
  });

  it("caixa já fechado: o fechamento não muda; a devolução em dinheiro sai do caixa aberto de quem cancela", async () => {
    const caixaCarlos = await abrir(carlos, mercado, 10000);
    const v = await venderArroz(carlos, 3); // R$ 83,70 em dinheiro
    await valor(carlos, "select public.fechar_caixa($1, 18370)", [caixaCarlos]);
    const fechado = async () =>
      (await db.query<Linha>("select esperado_centavos, contado_centavos, diferenca_centavos, resumo from public.caixas where id = $1", [caixaCarlos])).rows[0];
    const antes = await fechado();

    // gerente sem caixa aberto: precisa abrir para devolver em dinheiro
    expect(await deveFalhar(cancelar(gil, v.venda_id))).toMatch(/abra o seu caixa/);
    expect(await estoque(arroz)).toBe(47); // nada mudou com a recusa

    // caixa do gerente sem dinheiro suficiente
    const caixaGil = await abrir(gil, mercado, 5000);
    expect(await deveFalhar(cancelar(gil, v.venda_id))).toMatch(/Não há dinheiro suficiente.*R\$ 33,70/);

    await valor(gil, "select public.movimentar_caixa($1, 'suprimento', 5000, 'troco')", [caixaGil]);
    const r = await cancelar(gil, v.venda_id, "Produto com defeito");
    expect(r).toMatchObject({ caixa_aberto: false, dinheiro: 8370, devolvido: 8370 });
    expect(await fechado()).toEqual(antes); // o fechamento do Carlos não mudou
    expect(await esperado(gil, caixaGil)).toBe(10000 - 8370);
    const mov = (await db.query<Linha>("select tipo::text, valor_centavos, motivo, venda_id, criado_por from public.caixa_movimentos where caixa_id = $1 and tipo = 'devolucao'", [caixaGil])).rows;
    expect(mov).toEqual([{ tipo: "devolucao", valor_centavos: 8370, motivo: `Cancelamento da venda nº ${v.numero}`, venda_id: v.venda_id, criado_por: gil }]);
    expect(await valor<Linha>(gil, "select public.resumo_caixa($1)", [caixaGil])).toMatchObject({ devolucoes: 8370 });
    expect(await estoque(arroz)).toBe(50);
  });

  it("caixa fechado, sem devolução em dinheiro: cancela sem movimento de caixa", async () => {
    const caixaCarlos = await abrir(carlos, mercado, 0);
    const v = await venderArroz(carlos, 1);
    await valor(carlos, "select public.fechar_caixa($1, 2790)", [caixaCarlos]);
    const r = await cancelar(ana, v.venda_id, "Troca combinada com o cliente", false);
    expect(r).toMatchObject({ dinheiro: 2790, devolvido: 0 });
    expect(Number(await valor(ana, "select count(*) from public.caixa_movimentos where venda_id = $1", [v.venda_id]))).toBe(0);
  });

  it("devolução não é lançada à mão: sangria/suprimento só", async () => {
    const caixa = await valor<string>(gil, "select id from public.caixas where loja_id = $1 and operador_id = $2 and status = 'aberto'", [mercado, gil]);
    expect(await deveFalhar(valor(gil, "select public.movimentar_caixa($1, 'devolucao', 100)", [caixa]))).toMatch(/só pelo cancelamento/);
  });

  it("venda em caixa (CX) devolve as unidades; produto que não controla estoque não muda", async () => {
    await db.query("update public.produtos set unidades_caixa = 6, preco_caixa_centavos = 4800 where id = $1", [feijao]);
    const antes = await estoque(feijao);
    const v = await vender(olivia, { loja_id: mercado, itens: [{ produto_id: feijao, quantidade: "2", modo: "CX" }], pagamentos: [{ forma: "pix", valor_centavos: 9600 }] });
    expect(await estoque(feijao)).toBe(antes - 12);
    await cancelar(olivia, v.venda_id);
    expect(await estoque(feijao)).toBe(antes);
  });

  it("posto: o tanque volta", async () => {
    await abrir(pedro, posto, 0);
    const gasolina = (await db.query<{ id: string }>("select id from public.produtos where loja_id = $1 and nome = 'Gasolina comum'", [posto])).rows[0].id;
    const bico = await valor<string>(pedro, "select b.id from public.bicos b join public.tanques t on t.id = b.tanque_id where t.produto_id = $1 limit 1", [gasolina]);
    const frentista = await valor<string>(pedro, "insert into public.funcionarios (loja_id, nome, funcao) values ($1, 'Zé', 'frentista') returning id", [posto]);
    const tanque = async () => Number(await valor(pedro, "select t.estoque_litros from public.tanques t join public.bicos b on b.tanque_id = t.id where b.id = $1", [bico]));
    const antes = await tanque();
    const v = await vender(pedro, { loja_id: posto, funcionario_id: frentista, itens: [{ produto_id: gasolina, bico_id: bico, valor_centavos: 5000 }], pagamentos: [{ forma: "pix", valor_centavos: 5000 }] });
    expect(await tanque()).toBeLessThan(antes);
    await cancelar(pedro, v.venda_id, "Abastecimento lançado errado");
    expect(await tanque()).toBe(antes);
  });

  it("histórico do produto mostra a venda e o cancelamento (com quem e o motivo)", async () => {
    const hist = await valor<{ tipo: string; quantidade: number; usuario: string; motivo: string | null; venda_numero: number | null }[]>(gil, "select public.historico_estoque($1, 200)", [arroz]);
    const canc = hist.filter((h) => h.tipo === "cancelamento");
    expect(canc.length).toBeGreaterThanOrEqual(4);
    expect(canc).toEqual(expect.arrayContaining([expect.objectContaining({ usuario: "gil", motivo: "Produto com defeito", quantidade: 3 })]));
    // cada venda cancelada continua aparecendo como venda (ela baixou o estoque na hora)
    for (const c of canc) expect(hist.some((h) => h.tipo === "venda" && h.venda_numero === c.venda_numero)).toBe(true);
  });
});

describe("lista de vendas", () => {
  it("totais contam só as concluídas; canceladas à parte; soma confere com as linhas", async () => {
    const l = await listar(ana);
    const concluidas = l.linhas.filter((x) => x.status === "concluida");
    const canceladas = l.linhas.filter((x) => x.status === "cancelada");
    expect(l.vendas).toBe(concluidas.length);
    expect(l.total).toBe(concluidas.reduce((s, x) => s + Number(x.total), 0));
    expect(l.canceladas).toBe(canceladas.length);
    expect(l.total_cancelado).toBe(canceladas.reduce((s, x) => s + Number(x.total), 0));
    expect(l.canceladas).toBeGreaterThan(0);
    // mais recentes primeiro
    const numeros = l.linhas.map((x) => Number(x.numero));
    expect([...numeros].sort((a, b) => b - a)).toEqual(numeros);
    expect(l.linhas[0]).toMatchObject({ operador: expect.any(String), caixa_numero: expect.any(Number), itens: expect.any(Number), formas: expect.any(Array) });
  });

  it("filtros: situação, forma, operador e cliente", async () => {
    expect((await listar(ana, { status: "cancelada" })).linhas.every((x) => x.status === "cancelada")).toBe(true);
    const pix = await listar(ana, { forma: "pix" });
    expect(pix.linhas.length).toBeGreaterThan(0);
    expect(pix.linhas.every((x) => (x.formas as string[]).includes("pix"))).toBe(true);
    const doCarlos = await listar(ana, { operador: carlos });
    expect(doCarlos.linhas.length).toBeGreaterThan(0);
    expect(doCarlos.linhas.every((x) => x.operador === "carlos")).toBe(true);

    const cliente = await valor<string>(ana, "select public.salvar_cliente($1::jsonb)", [JSON.stringify({ loja_id: mercado, nome: "Dona Maria" })]);
    await vender(olivia, { loja_id: mercado, cliente_id: cliente, itens: [{ produto_id: arroz, quantidade: "1" }], pagamentos: [{ forma: "prazo", valor_centavos: 2790 }] });
    const daMaria = await listar(ana, { cliente });
    expect(daMaria.linhas).toEqual([expect.objectContaining({ cliente: "Dona Maria", formas: ["prazo"] })]);
  });

  it("operador vê só as próprias vendas, mesmo pedindo as de outro", async () => {
    const l = await listar(olivia, { operador: carlos });
    expect(l.linhas.length).toBeGreaterThan(0);
    expect(l.linhas.every((x) => x.operador === "olivia")).toBe(true);
  });

  it("período em dias de São Paulo; páginas; período inválido; outra loja não acessa", async () => {
    expect((await listar(ana, { de: "2020-01-01", ate: "2020-01-31" })).linhas).toEqual([]);
    const tudo = await listar(ana);
    const p1 = await listar(ana, { limite: 2, pagina: 0 });
    const p2 = await listar(ana, { limite: 2, pagina: 1 });
    expect(p1.linhas).toHaveLength(2);
    expect(p1.tem_mais).toBe(true);
    expect([...p1.linhas, ...p2.linhas].map((x) => x.venda_id)).toEqual(tudo.linhas.slice(0, 4).map((x) => x.venda_id));
    expect(p1.total).toBe(tudo.total); // totais do filtro inteiro, não da página
    expect(await deveFalhar(listar(ana, { de: hoje(), ate: "2020-01-01" }))).toMatch(/Período inválido/);
    expect(await deveFalhar(listar(bruno))).toMatch(/não tem acesso/);
  });
});
