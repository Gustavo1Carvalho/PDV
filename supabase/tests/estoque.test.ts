/**
 * Produtos e estoque (3A): cadastro, vínculo de código, custo médio, contagem,
 * ajuste, tanques, histórico, importação de planilha e etiqueta de balança.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { como, criarBanco, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let ana: string; // dona do mercado
let gil: string; // gerente
let olivia: string; // operadora
let pedro: string; // dono do posto
let bruno: string; // outra loja
let mercado: string;
let posto: string;

type Linha = Record<string, unknown>;
const um = async (user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => (await tx.query<Linha>(sql, params)).rows[0]);
const valor = async <T = unknown>(user: string | null, sql: string, params: unknown[] = []) =>
  Object.values((await um(user, sql, params)) ?? {})[0] as T;
const produto = async (loja: string, nome: string) =>
  (await db.query<{ id: string }>("select id from public.produtos where loja_id = $1 and nome = $2", [loja, nome])).rows[0].id;
const salvar = (user: string, p: Record<string, unknown>) =>
  valor<string>(user, "select public.salvar_produto($1::jsonb)", [JSON.stringify(p)]);
const estoque = async (id: string) => Number((await db.query<{ e: string }>("select estoque as e from public.produtos where id = $1", [id])).rows[0].e);
const custo = async (id: string) => Number((await db.query<{ c: string }>("select custo_centavos as c from public.produto_custos where produto_id = $1", [id])).rows[0].c);

/** EAN-13 com dígito verificador. */
function ean13(doze: string) {
  const soma = [...doze].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
  return doze + ((10 - (soma % 10)) % 10);
}

beforeAll(async () => {
  db = await criarBanco();
  [ana, gil, olivia, pedro, bruno] = await Promise.all(["ana", "gil", "olivia", "pedro", "bruno"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)));
  mercado = await valor<string>(ana, "select public.criar_loja('Mercadinho', 'comercio')");
  posto = await valor<string>(pedro, "select public.criar_loja('Posto', 'posto')");
  await valor(bruno, "select public.criar_loja('Loja do Bruno', 'comercio')");
  await como(db, ana, (tx) =>
    tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'gerente'), ($1, $3, 'operador')", [mercado, gil, olivia]),
  );
}, 60_000);

describe("cadastro de produto", () => {
  it("gerente cadastra com custo; operador não cadastra; outra loja não acessa", async () => {
    const id = await salvar(gil, { loja_id: mercado, nome: "Biscoito recheado 140 g", unidade: "UN", preco_centavos: 450, custo_centavos: 280, codigo_barras: "7890000000017" });
    expect(await custo(id)).toBe(280);
    const p = await um(gil, "select estoque, estoque_contado_em, codigo_vinculado_por from public.produtos where id = $1", [id]);
    expect(p).toMatchObject({ estoque: "0.000", estoque_contado_em: null, codigo_vinculado_por: gil });
    expect(await deveFalhar(salvar(olivia, { loja_id: mercado, nome: "X", preco_centavos: 100 }))).toMatch(/Só gerente ou dono/);
    expect(await deveFalhar(salvar(bruno, { loja_id: mercado, nome: "X", preco_centavos: 100 }))).toMatch(/não tem acesso/);
  });

  it("mensagens claras: código repetido, caixa incompleta, litros fora do combustível, balança", async () => {
    expect(await deveFalhar(salvar(gil, { loja_id: mercado, nome: "Outro", preco_centavos: 100, codigo_barras: "7890000000017" }))).toMatch(/já está em outro produto/);
    expect(await deveFalhar(salvar(gil, { loja_id: mercado, nome: "Lata", preco_centavos: 100, unidades_caixa: 12 }))).toMatch(/unidades e o preço da caixa/);
    expect(await deveFalhar(salvar(gil, { loja_id: mercado, nome: "Óleo", unidade: "L", preco_centavos: 100 }))).toMatch(/litros só para combustível/);
    expect(await deveFalhar(salvar(gil, { loja_id: mercado, nome: "Pão", unidade: "UN", preco_centavos: 100, codigo_balanca: "0001" }))).toMatch(/só para produto vendido por quilo/);
    expect(await deveFalhar(salvar(gil, { loja_id: mercado, nome: "Pão", unidade: "KG", preco_centavos: 100, codigo_balanca: "01" }))).toMatch(/deve ter 4 dígitos/);
    expect(await deveFalhar(salvar(gil, { loja_id: mercado, nome: "", preco_centavos: 100 }))).toMatch(/Informe o nome/);
  });

  it("alteração mexe só no que veio; custo só se vier", async () => {
    const id = await produto(mercado, "Biscoito recheado 140 g");
    await salvar(gil, { loja_id: mercado, id, preco_centavos: 499 });
    expect(await um(gil, "select nome, preco_centavos, codigo_barras from public.produtos where id = $1", [id])).toEqual({
      nome: "Biscoito recheado 140 g", preco_centavos: 499, codigo_barras: "7890000000017",
    });
    expect(await custo(id)).toBe(280);
  });

  it("estoque e código não mudam por escrita direta; preço muda (gerente)", async () => {
    const id = await produto(mercado, "Biscoito recheado 140 g");
    expect(await deveFalhar(como(db, gil, (tx) => tx.query("update public.produtos set estoque = 99 where id = $1", [id])))).toMatch(/permission denied/);
    expect(await deveFalhar(como(db, gil, (tx) => tx.query("update public.produtos set codigo_barras = '1' where id = $1", [id])))).toMatch(/permission denied/);
    expect(await deveFalhar(como(db, pedro, (tx) => tx.query("update public.tanques set estoque_litros = 1")))).toMatch(/permission denied/);
    const afetadas = await como(db, gil, async (tx) => (await tx.query("update public.produtos set preco_centavos = 450 where id = $1", [id])).affectedRows);
    expect(afetadas).toBe(1);
  });
});

describe("vincular código", () => {
  it("operador vincula em produto sem código; fica registrado quem e quando", async () => {
    const leite = await produto(mercado, "Leite integral 1 L");
    await valor(olivia, "select public.vincular_codigo($1, '7891111111119')", [leite]);
    const p = await um(gil, "select codigo_barras, codigo_vinculado_por, codigo_vinculado_em is not null as quando from public.produtos where id = $1", [leite]);
    expect(p).toEqual({ codigo_barras: "7891111111119", codigo_vinculado_por: olivia, quando: true });
  });

  it("operador não troca um código existente; gerente troca; código repetido recusa", async () => {
    const leite = await produto(mercado, "Leite integral 1 L");
    expect(await deveFalhar(valor(olivia, "select public.vincular_codigo($1, '7892222222222')", [leite]))).toMatch(/Peça a um gerente/);
    await valor(gil, "select public.vincular_codigo($1, '7892222222222')", [leite]);
    const cafe = await produto(mercado, "Café torrado e moído 500 g");
    expect(await deveFalhar(valor(olivia, "select public.vincular_codigo($1, '7892222222222')", [cafe]))).toMatch(/já está em outro produto/);
    expect(await deveFalhar(valor(bruno, "select public.vincular_codigo($1, '123456')", [cafe]))).toMatch(/não tem acesso/);
  });
});

describe("movimentos de estoque", () => {
  it("entrada em produto nunca contado: o saldo vira o que chegou; depois custo médio", async () => {
    const arroz = await produto(mercado, "Arroz branco tipo 1 5 kg");
    await db.query("update public.produtos set estoque = -2 where id = $1", [arroz]); // vendeu antes de contar
    const r1 = await valor<Linha>(gil, "select public.entrada_estoque($1, 10, 22000, 'Atacadão', 'NF 123')", [arroz]);
    expect(r1).toEqual({ estoque: 10, custo_medio: 2200, estava_contado: false });
    // 10 × 22,00 + 10 un por 260,00 → (220 + 260) ÷ 20 = 24,00
    const r2 = await valor<Linha>(gil, "select public.entrada_estoque($1, 10, 26000)", [arroz]);
    expect(r2).toEqual({ estoque: 20, custo_medio: 2400, estava_contado: true });
    expect(await custo(arroz)).toBe(2400);
    // sem valor pago: soma o estoque e mantém o custo
    await valor(gil, "select public.entrada_estoque($1, 5)", [arroz]);
    expect(await estoque(arroz)).toBe(25);
    expect(await custo(arroz)).toBe(2400);
  });

  it("contagem e ajuste (motivo obrigatório; UN inteiro)", async () => {
    const arroz = await produto(mercado, "Arroz branco tipo 1 5 kg");
    expect(await valor<Linha>(gil, "select public.contar_estoque($1, 23)", [arroz])).toEqual({ anterior: 25, novo: 23, diferenca: -2, estava_contado: true });
    expect(await deveFalhar(valor(gil, "select public.ajustar_estoque($1, -1, '  ')", [arroz]))).toMatch(/motivo/);
    expect(await deveFalhar(valor(gil, "select public.ajustar_estoque($1, -1.5, 'Quebra')", [arroz]))).toMatch(/número inteiro/);
    expect(await valor<Linha>(gil, "select public.ajustar_estoque($1, -1, 'Quebra')", [arroz])).toEqual({ anterior: 23, novo: 22 });
    // quilo aceita 3 casas
    const banana = await produto(mercado, "Banana prata");
    await valor(gil, "select public.contar_estoque($1, 12.345)", [banana]);
    expect(await estoque(banana)).toBe(12.345);
  });

  it("operador não mexe no estoque; combustível só pelo tanque", async () => {
    const arroz = await produto(mercado, "Arroz branco tipo 1 5 kg");
    expect(await deveFalhar(valor(olivia, "select public.entrada_estoque($1, 1)", [arroz]))).toMatch(/Só gerente ou dono/);
    expect(await deveFalhar(valor(olivia, "select public.contar_estoque($1, 1)", [arroz]))).toMatch(/Só gerente ou dono/);
    const gasolina = await produto(posto, "Gasolina comum");
    expect(await deveFalhar(valor(pedro, "select public.entrada_estoque($1, 100)", [gasolina]))).toMatch(/controlado pelos tanques/);
  });

  it("histórico junta movimentos e vendas; só gerente/dono", async () => {
    const arroz = await produto(mercado, "Arroz branco tipo 1 5 kg");
    await valor(ana, "select public.abrir_caixa($1, 0)", [mercado]);
    await valor(ana, "select public.finalizar_venda($1::jsonb)", [
      JSON.stringify({ loja_id: mercado, chave: randomUUID(), itens: [{ produto_id: arroz, quantidade: "2" }], pagamentos: [{ forma: "pix", valor_centavos: 5580 }] }),
    ]);
    const h = await valor<{ tipo: string; quantidade: number; usuario: string; venda_numero: number | null }[]>(gil, "select public.historico_estoque($1)", [arroz]);
    expect(h.map((x) => x.tipo)).toEqual(["venda", "ajuste", "contagem", "entrada", "entrada", "entrada"]);
    expect(h[0]).toMatchObject({ quantidade: -2, usuario: "ana", venda_numero: 1 });
    expect(await estoque(arroz)).toBe(20);
    expect(await deveFalhar(valor(olivia, "select public.historico_estoque($1)", [arroz]))).toMatch(/Só gerente ou dono/);
    expect(await valor(olivia, "select count(*)::int from public.estoque_movimentos")).toBe(0); // RLS: tem custo
  });
});

describe("posto: tanques", () => {
  let tanque: string;
  let gasolina: string;
  beforeAll(async () => {
    gasolina = await produto(posto, "Gasolina comum");
    tanque = (await db.query<{ id: string }>("select id from public.tanques where produto_id = $1", [gasolina])).rows[0].id;
  });

  it("descarga com custo médio e limite da capacidade; medição registra a diferença", async () => {
    const r = await valor<Linha>(pedro, "select public.descarregar_tanque($1, 10000, 5650000, 'Distribuidora X', 'NF 9')", [tanque]);
    expect(r).toEqual({ estoque: 10000, custo_medio: 565, estava_contado: false });
    // 10.000 L a 5,65 + 5.000 L a 5,80 → 5,70
    expect((await valor<Linha>(pedro, "select public.descarregar_tanque($1, 5000, 2900000)", [tanque])).custo_medio).toBe(570);
    expect(await deveFalhar(valor(pedro, "select public.descarregar_tanque($1, 20000)", [tanque]))).toMatch(/passa da capacidade.*15000 L/);
    expect(await valor<Linha>(pedro, "select public.medir_tanque($1, 14950.5)", [tanque])).toEqual({
      anterior: 15000, novo: 14950.5, diferenca: -49.5, estava_contado: true,
    });
    expect(await deveFalhar(valor(bruno, "select public.medir_tanque($1, 1)", [tanque]))).toMatch(/não tem acesso/);
  });
});

describe("importação de planilha", () => {
  it("cria, atualiza pelo nome, cria categoria e conta estoque, tudo de uma vez", async () => {
    const r = await valor<Linha>(gil, "select public.importar_produtos($1, $2::jsonb)", [
      mercado,
      JSON.stringify([
        { linha: 2, nome: "Sabonete 85 g", categoria: "Higiene", codigo_barras: "7893333333336", unidade: "UN", preco_centavos: 249, custo_centavos: 150, estoque: 48, estoque_minimo: 12 },
        { linha: 3, nome: "feijão carioca 1 kg", preco_centavos: 899 }, // já existe (nome sem diferenciar maiúsculas)
      ]),
    ]);
    expect(r).toEqual({ criados: 1, atualizados: 1, contados: 1 });
    const sabonete = await produto(mercado, "Sabonete 85 g");
    expect(await estoque(sabonete)).toBe(48);
    expect(await custo(sabonete)).toBe(150);
    expect(await valor(gil, "select c.nome from public.produtos p join public.categorias c on c.id = p.categoria_id where p.id = $1", [sabonete])).toBe("Higiene");
    const feijao = await produto(mercado, "feijão carioca 1 kg"); // o nome da planilha passa a valer
    expect(await valor(gil, "select preco_centavos from public.produtos where id = $1", [feijao])).toBe(899);
  });

  it("erro numa linha desfaz tudo e diz qual linha", async () => {
    const antes = await valor<number>(gil, "select count(*)::int from public.produtos where loja_id = $1", [mercado]);
    const msg = await deveFalhar(valor(gil, "select public.importar_produtos($1, $2::jsonb)", [
      mercado,
      JSON.stringify([{ linha: 2, nome: "Novo A", preco_centavos: 100 }, { linha: 3, nome: "Novo B" }]),
    ]));
    expect(msg).toMatch(/Linha 3: Informe o preço de venda/);
    expect(await valor<number>(gil, "select count(*)::int from public.produtos where loja_id = $1", [mercado])).toBe(antes);
    expect(await deveFalhar(valor(olivia, "select public.importar_produtos($1, '[{}]'::jsonb)", [mercado]))).toMatch(/Só gerente ou dono/);
  });
});

describe("etiqueta de balança", () => {
  let banana: string;
  let queijo: string;
  const vender = (etiqueta: string, pagar: number) =>
    valor<Linha>(ana, "select public.finalizar_venda($1::jsonb)", [
      JSON.stringify({ loja_id: mercado, chave: randomUUID(), itens: [{ etiqueta }], pagamentos: [{ forma: "pix", valor_centavos: pagar }] }),
    ]);
  const item = (vendaId: unknown) => um(ana, "select produto_id, quantidade, total_centavos from public.venda_itens where venda_id = $1", [vendaId]);

  beforeAll(async () => {
    banana = await produto(mercado, "Banana prata"); // R$ 6,99/kg
    queijo = await produto(mercado, "Queijo muçarela fatiado"); // R$ 49,90/kg
    await salvar(gil, { loja_id: mercado, id: banana, codigo_balanca: "0001" });
    await salvar(gil, { loja_id: mercado, id: queijo, codigo_balanca: "0002" });
  });

  it("preço total (padrão): vale o valor impresso e a quantidade é calculada", async () => {
    // 2 | 0001 | 00 | 00874 | dv  → R$ 8,74 de banana = 1,250 kg
    const r = await vender(ean13("200010000874"), 874);
    expect(await item(r.venda_id)).toEqual({ produto_id: banana, quantidade: "1.250", total_centavos: 874 });
    // R$ 12,47 de queijo: 0,250 kg × 49,90 daria 12,48 — vale o impresso
    const q = await vender(ean13("200020001247"), 1247);
    expect(await item(q.venda_id)).toEqual({ produto_id: queijo, quantidade: "0.250", total_centavos: 1247 });
  });

  it("peso: a quantidade vem da etiqueta e o total é calculado", async () => {
    await como(db, ana, (tx) => tx.query("update public.lojas set balanca_tipo = 'peso' where id = $1", [mercado]));
    // 1.250 g de banana → 1,250 × 6,99 = 8,7375 → 8,74
    const r = await vender(ean13("200010001250"), 874);
    expect(await item(r.venda_id)).toEqual({ produto_id: banana, quantidade: "1.250", total_centavos: 874 });
    await como(db, ana, (tx) => tx.query("update public.lojas set balanca_tipo = 'preco' where id = $1", [mercado]));
  });

  it("dígito verificador errado ou código desconhecido: recusa com mensagem clara", async () => {
    expect(await deveFalhar(vender("2000100008740", 874))).toMatch(/código inválido/);
    expect(await deveFalhar(vender(ean13("299990000874"), 874))).toMatch(/Nenhum produto com o código de balança 9999/);
  });
});
