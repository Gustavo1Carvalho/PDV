/**
 * Caixa e venda: regras de dinheiro, estoque, numeração, idempotência e permissões.
 * Rodam as migrações reais num Postgres em memória (PGlite).
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarLoja, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
// Comércio
let ana: string; // dona
let olivia: string; // operadora
let gil: string; // gerente
let mercado: string;
// Posto
let pedro: string; // dono do posto
let posto: string;
let frentista: string;
// Distribuidora
let dora: string;
let distrib: string;
// Outra loja
let bruno: string;

type Linha = Record<string, unknown>;
const um = async (user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => (await tx.query<Linha>(sql, params)).rows[0]);
const valor = async <T = unknown>(user: string | null, sql: string, params: unknown[] = []) =>
  Object.values((await um(user, sql, params)) ?? {})[0] as T;

const produto = (user: string, loja: string, nome: string) =>
  valor<string>(user, "select id from public.produtos where loja_id = $1 and nome = $2", [loja, nome]);

const vender = (user: string, venda: Record<string, unknown>) =>
  valor<Record<string, unknown>>(user, "select public.finalizar_venda($1::jsonb)", [JSON.stringify({ chave: randomUUID(), ...venda })]);

const abrirCaixa = (user: string, loja: string, fundo = 20000) =>
  valor<string>(user, "select public.abrir_caixa($1, $2)", [loja, fundo]);

beforeAll(async () => {
  db = await criarBanco();
  [ana, olivia, gil, pedro, dora, bruno] = await Promise.all(
    ["ana", "olivia", "gil", "pedro", "dora", "bruno"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)),
  );
  mercado = await criarLoja(db, ana, "Mercadinho Bom Preço", "comercio");
  posto = await criarLoja(db, pedro, "Posto Estrela", "posto");
  distrib = await criarLoja(db, dora, "Distribuidora Gelada", "distribuidora");
  await criarLoja(db, bruno, "Loja do Bruno", "comercio");

  await comoAdmin(db, (tx) =>
    tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'operador'), ($1, $3, 'gerente')", [mercado, olivia, gil]),
  );
  // Estoque inicial (direto no banco: pelo app, só pelas funções de estoque)
  await db.query("update public.produtos set estoque = 50, estoque_contado_em = now() where loja_id = $1", [mercado]); // preparação (direto, como administrador)
  await db.query("update public.produtos set estoque = 240, estoque_contado_em = now() where loja_id = $1", [distrib]); // preparação (direto, como administrador)
  await db.query("update public.tanques set estoque_litros = 5000, estoque_contado_em = now() where loja_id = $1", [posto]); // preparação (direto, como administrador)
  frentista = await valor<string>(pedro, "insert into public.funcionarios (loja_id, nome, funcao) values ($1, 'Zé Frentista', 'frentista') returning id", [posto]);
}, 60_000);

describe("caixa", () => {
  it("não vende sem caixa aberto", async () => {
    const arroz = await produto(olivia, mercado, "Arroz branco tipo 1 5 kg");
    const msg = await deveFalhar(vender(olivia, { loja_id: mercado, itens: [{ produto_id: arroz, quantidade: "1" }], pagamentos: [{ forma: "pix", valor_centavos: 2790 }] }));
    expect(msg).toMatch(/Abra o caixa/);
  });

  it("cada operador abre o próprio caixa, um por vez", async () => {
    await abrirCaixa(olivia, mercado);
    expect(await deveFalhar(abrirCaixa(olivia, mercado))).toMatch(/já tem um caixa aberto/);
    await abrirCaixa(gil, mercado); // outro operador, outro caixa
    expect(await valor<number>(gil, "select count(*)::int from public.caixas where loja_id = $1 and status = 'aberto'", [mercado])).toBe(2);
  });

  it("operador vê só o próprio caixa; gerente vê todos", async () => {
    expect(await valor<number>(olivia, "select count(*)::int from public.caixas")).toBe(1);
    expect(await valor<number>(gil, "select count(*)::int from public.caixas")).toBe(2);
  });

  it("não deixa escrever direto nas tabelas (só pelas funções)", async () => {
    const caixa = await valor<string>(olivia, "select id from public.caixas");
    await deveFalhar(
      um(olivia, "insert into public.caixa_movimentos (loja_id, caixa_id, tipo, valor_centavos, criado_por) values ($1, $2, 'suprimento', 100, $3)", [mercado, caixa, olivia]),
    );
    const afetadas = await como(db, olivia, async (tx) => (await tx.query("update public.caixas set fundo_centavos = 999999")).affectedRows);
    expect(afetadas).toBe(0);
  });
});

describe("finalizar_venda", () => {
  it("numera por loja, usa o preço do banco e baixa o estoque", async () => {
    const arroz = await produto(olivia, mercado, "Arroz branco tipo 1 5 kg");
    const r = await vender(olivia, {
      loja_id: mercado,
      // preço "adulterado" enviado pelo navegador é ignorado
      itens: [{ produto_id: arroz, quantidade: "2", preco_centavos: 1 }],
      pagamentos: [{ forma: "pix", valor_centavos: 5580 }],
    });
    expect(r).toMatchObject({ numero: 1, total_centavos: 5580, repetida: false });
    expect(Number(await valor(olivia, "select estoque from public.produtos where id = $1", [arroz]))).toBe(48);
  });

  it("é idempotente: a mesma chave não registra duas vezes nem consome número", async () => {
    const feijao = await produto(olivia, mercado, "Feijão carioca 1 kg");
    const venda = { chave: randomUUID(), loja_id: mercado, itens: [{ produto_id: feijao, quantidade: "1" }], pagamentos: [{ forma: "dinheiro", valor_centavos: 879, recebido_centavos: 1000 }] };
    const r1 = await valor<Record<string, unknown>>(olivia, "select public.finalizar_venda($1::jsonb)", [JSON.stringify(venda)]);
    const r2 = await valor<Record<string, unknown>>(olivia, "select public.finalizar_venda($1::jsonb)", [JSON.stringify(venda)]);
    expect(r1).toMatchObject({ numero: 2, repetida: false, troco_centavos: 121 });
    expect(r2).toMatchObject({ numero: 2, repetida: true, venda_id: r1.venda_id, troco_centavos: 121 });
    expect(Number(await valor(olivia, "select estoque from public.produtos where id = $1", [feijao]))).toBe(49);
    const r3 = await vender(olivia, { loja_id: mercado, itens: [{ produto_id: feijao, quantidade: "1" }], pagamentos: [{ forma: "pix", valor_centavos: 879 }] });
    expect(r3.numero).toBe(3);
  });

  it("quilo com 3 casas e arredondamento meio para cima", async () => {
    const queijo = await produto(olivia, mercado, "Queijo muçarela fatiado"); // R$ 49,90/kg
    const r = await vender(olivia, { loja_id: mercado, itens: [{ produto_id: queijo, quantidade: "1.250" }], pagamentos: [{ forma: "debito", valor_centavos: 6238 }] });
    expect(r.total_centavos).toBe(6238); // 62,375 → 62,38
    expect(await deveFalhar(vender(olivia, { loja_id: mercado, itens: [{ produto_id: queijo, quantidade: "1.2345" }], pagamentos: [{ forma: "pix", valor_centavos: 1 }] }))).toMatch(/Quantidade inválida/);
  });

  it("recusa fração em item por unidade", async () => {
    const arroz = await produto(olivia, mercado, "Arroz branco tipo 1 5 kg");
    expect(await deveFalhar(vender(olivia, { loja_id: mercado, itens: [{ produto_id: arroz, quantidade: "1.5" }], pagamentos: [{ forma: "pix", valor_centavos: 4185 }] }))).toMatch(/número inteiro/);
  });

  it("guarda o custo do momento: gerente vê, operador não", async () => {
    expect(await valor<number>(gil, "select count(*)::int from public.venda_item_custos")).toBeGreaterThan(0);
    expect(await valor<number>(olivia, "select count(*)::int from public.venda_item_custos")).toBe(0);
    expect(await valor<number>(olivia, "select count(*)::int from public.venda_itens")).toBeGreaterThan(0);
  });

  it("política 'avisar' (padrão): vende e avisa estoque negativo", async () => {
    const leite = await produto(olivia, mercado, "Leite integral 1 L");
    await db.query("update public.produtos set estoque = 1 where id = $1", [leite]); // preparação (direto, como administrador)
    const r = await vender(olivia, { loja_id: mercado, itens: [{ produto_id: leite, quantidade: "3" }], pagamentos: [{ forma: "pix", valor_centavos: 1647 }] });
    expect(r.avisos).toEqual([{ produto: "Leite integral 1 L", estoque: -2 }]);
  });

  it("política 'bloquear': recusa e não altera nada", async () => {
    const leite = await produto(olivia, mercado, "Leite integral 1 L");
    await como(db, ana, (tx) => tx.query("update public.lojas set venda_sem_estoque = 'bloquear' where id = $1", [mercado]));
    const numeroAntes = await valor<number>(gil, "select max(numero)::int from public.vendas where loja_id = $1", [mercado]);
    const msg = await deveFalhar(vender(olivia, { loja_id: mercado, itens: [{ produto_id: leite, quantidade: "1" }], pagamentos: [{ forma: "pix", valor_centavos: 549 }] }));
    expect(msg).toMatch(/Estoque insuficiente de Leite integral 1 L/);
    expect(Number(await valor(olivia, "select estoque from public.produtos where id = $1", [leite]))).toBe(-2);
    // Transação desfeita: o número também não foi consumido
    const proxima = await vender(olivia, { loja_id: mercado, itens: [{ produto_id: await produto(olivia, mercado, "Arroz branco tipo 1 5 kg"), quantidade: "1" }], pagamentos: [{ forma: "pix", valor_centavos: 2790 }] });
    expect(proxima.numero).toBe(numeroAntes + 1);
    await como(db, ana, (tx) => tx.query("update public.lojas set venda_sem_estoque = 'avisar' where id = $1", [mercado]));
  });

  it("produto nunca contado: vende sem avisar nem bloquear, mesmo com 'bloquear'", async () => {
    const acucar = await produto(olivia, mercado, "Açúcar refinado 1 kg");
    const preco = await valor<number>(olivia, "select preco_centavos from public.produtos where id = $1", [acucar]);
    await db.query("update public.produtos set estoque = 0, estoque_contado_em = null where id = $1", [acucar]); // preparação (direto, como administrador)
    await como(db, ana, (tx) => tx.query("update public.lojas set venda_sem_estoque = 'bloquear' where id = $1", [mercado]));
    const r = await vender(olivia, { loja_id: mercado, itens: [{ produto_id: acucar, quantidade: "2" }], pagamentos: [{ forma: "pix", valor_centavos: preco * 2 }] });
    expect(r.avisos).toEqual([]);
    expect(Number(await valor(olivia, "select estoque from public.produtos where id = $1", [acucar]))).toBe(-2);
    await como(db, ana, (tx) => tx.query("update public.lojas set venda_sem_estoque = 'avisar' where id = $1", [mercado]));
  });

  it("desconto: operador até 5%; gerente sem limite", async () => {
    const cafe = await produto(olivia, mercado, "Café torrado e moído 500 g"); // 18,49 × 10 = 184,90
    const base = { loja_id: mercado, itens: [{ produto_id: cafe, quantidade: "10" }] };
    const ok = await vender(olivia, { ...base, desconto_centavos: 924, pagamentos: [{ forma: "pix", valor_centavos: 18490 - 924 }] });
    expect(ok.total_centavos).toBe(17566);
    const msg = await deveFalhar(vender(olivia, { ...base, desconto_centavos: 925, pagamentos: [{ forma: "pix", valor_centavos: 18490 - 925 }] }));
    expect(msg).toBe("Desconto acima do seu limite (5% do total). Peça a um gerente.");
    const gerente = await vender(gil, { ...base, desconto_centavos: 5000, pagamentos: [{ forma: "pix", valor_centavos: 13490 }] });
    expect(gerente.total_centavos).toBe(13490);
  });

  it("pagamento dividido com troco; soma precisa fechar; a prazo exige cliente", async () => {
    const sabao = await produto(olivia, mercado, "Sabão em pó 1 kg"); // 15,90
    const r = await vender(olivia, {
      loja_id: mercado,
      itens: [{ produto_id: sabao, quantidade: "2" }],
      pagamentos: [{ forma: "pix", valor_centavos: 1000 }, { forma: "dinheiro", valor_centavos: 2180, recebido_centavos: 5000 }],
    });
    expect(r).toMatchObject({ total_centavos: 3180, troco_centavos: 2820 });
    expect(await deveFalhar(vender(olivia, { loja_id: mercado, itens: [{ produto_id: sabao, quantidade: "1" }], pagamentos: [{ forma: "pix", valor_centavos: 1000 }] }))).toMatch(/não fecha com o total/);
    expect(await deveFalhar(vender(olivia, { loja_id: mercado, itens: [{ produto_id: sabao, quantidade: "1" }], pagamentos: [{ forma: "prazo", valor_centavos: 1590 }] }))).toMatch(/a prazo exige um cliente/);
    const cliente = await valor<string>(olivia, "select public.salvar_cliente($1::jsonb)", [JSON.stringify({ loja_id: mercado, nome: "Dona Maria" })]);
    const fiado = await vender(olivia, { loja_id: mercado, cliente_id: cliente, itens: [{ produto_id: sabao, quantidade: "1" }], pagamentos: [{ forma: "prazo", valor_centavos: 1590 }] });
    expect(fiado.total_centavos).toBe(1590);
  });

  it("isolamento: ninguém vende nem lê vendas de outra loja", async () => {
    const arroz = await produto(olivia, mercado, "Arroz branco tipo 1 5 kg");
    expect(await deveFalhar(vender(bruno, { loja_id: mercado, itens: [{ produto_id: arroz, quantidade: "1" }], pagamentos: [{ forma: "pix", valor_centavos: 2790 }] }))).toMatch(/não tem acesso/);
    expect(await valor<number>(bruno, "select count(*)::int from public.vendas where loja_id = $1", [mercado])).toBe(0);
    await deveFalhar(um(olivia, "insert into public.vendas (loja_id, numero, caixa_id, operador_id, chave_idempotencia, subtotal_centavos, total_centavos) select $1, 999, id, $2, gen_random_uuid(), 0, 0 from public.caixas limit 1", [mercado, olivia]));
  });

  it("loja bloqueada não vende nem abre caixa", async () => {
    // assinatura bloqueada pelo administrador (como servidor)
    await db.query(
      `insert into public.assinaturas (loja_id, plano_id, valor_centavos, dia_vencimento, dono_nome, dono_email, dono_whatsapp, dono_documento, bloqueada)
       select $1, id, 9990, 10, 'Ana', 'ana@exemplo.com', '11987654321', '52998224725', true from public.planos where nome = 'Completo'`,
      [mercado],
    );
    const arroz = await produto(olivia, mercado, "Arroz branco tipo 1 5 kg");
    expect(await deveFalhar(vender(olivia, { loja_id: mercado, itens: [{ produto_id: arroz, quantidade: "1" }], pagamentos: [{ forma: "pix", valor_centavos: 2790 }] }))).toMatch(/Loja bloqueada/);
    await db.query("delete from public.assinaturas where loja_id = $1", [mercado]);
  });
});

describe("distribuidora", () => {
  it("vende caixa fechada pelo preço da caixa e baixa as unidades", async () => {
    await abrirCaixa(dora, distrib);
    const lata = await produto(dora, distrib, "Cerveja lata 350 ml"); // un 3,99 · cx 12 = 44,90 · custo 2,90
    const r = await vender(dora, {
      loja_id: distrib,
      itens: [{ produto_id: lata, quantidade: "2", modo: "CX" }, { produto_id: lata, quantidade: "3", modo: "UN" }],
      pagamentos: [{ forma: "credito", valor_centavos: 2 * 4490 + 3 * 399 }],
    });
    expect(r.total_centavos).toBe(10177);
    expect(Number(await valor(dora, "select estoque from public.produtos where id = $1", [lata]))).toBe(240 - 24 - 3);
    const custoCx = await valor<number>(dora, "select c.custo_unitario_centavos::int from public.venda_item_custos c join public.venda_itens i on i.id = c.item_id where i.modo = 'CX'");
    expect(custoCx).toBe(290 * 12);
  });

  it("entrega exige cliente e endereço; taxa entra no total", async () => {
    const gelo = await produto(dora, distrib, "Gelo em cubos 5 kg");
    expect(await deveFalhar(vender(dora, { loja_id: distrib, entrega: { ativa: true, taxa_centavos: 500 }, itens: [{ produto_id: gelo, quantidade: "1" }], pagamentos: [{ forma: "pix", valor_centavos: 1700 }] }))).toMatch(/Entrega exige um cliente/);
    const cliente = await valor<string>(dora, "select public.salvar_cliente($1::jsonb)", [JSON.stringify({ loja_id: distrib, nome: "Bar do Zé", endereco: "Rua A, 10" })]);
    const r = await vender(dora, { loja_id: distrib, cliente_id: cliente, entrega: { ativa: true, taxa_centavos: 500 }, itens: [{ produto_id: gelo, quantidade: "1" }], pagamentos: [{ forma: "pix", valor_centavos: 1700 }] });
    expect(r.total_centavos).toBe(1700);
    expect(await valor(dora, "select endereco_entrega from public.vendas where id = $1", [r.venda_id])).toBe("Rua A, 10");
  });
});

describe("posto", () => {
  let bicoGasolina: string;
  let bicoEtanol: string;
  let gasolina: string;

  beforeAll(async () => {
    await abrirCaixa(pedro, posto, 10000);
    gasolina = await produto(pedro, posto, "Gasolina comum");
    bicoGasolina = await valor<string>(pedro, "select b.id from public.bicos b join public.tanques t on t.id = b.tanque_id where t.produto_id = $1", [gasolina]);
    bicoEtanol = await valor<string>(pedro, "select b.id from public.bicos b join public.tanques t on t.id = b.tanque_id join public.produtos p on p.id = t.produto_id where p.nome = 'Etanol'");
  });

  it("venda por valor: total exato e litros truncados; baixa o tanque", async () => {
    const r = await vender(pedro, {
      loja_id: posto, funcionario_id: frentista,
      itens: [{ produto_id: gasolina, bico_id: bicoGasolina, valor_centavos: 5000 }],
      pagamentos: [{ forma: "dinheiro", valor_centavos: 5000, recebido_centavos: 5000 }],
    });
    expect(r.total_centavos).toBe(5000);
    expect(Number(await valor(pedro, "select quantidade from public.venda_itens where venda_id = $1", [r.venda_id]))).toBe(7.949);
    expect(Number(await valor(pedro, "select estoque_litros from public.tanques where produto_id = $1", [gasolina]))).toBe(5000 - 7.949);
  });

  it("venda por litros", async () => {
    const r = await vender(pedro, {
      loja_id: posto, funcionario_id: frentista,
      itens: [{ produto_id: gasolina, bico_id: bicoGasolina, quantidade: "20.254" }],
      pagamentos: [{ forma: "credito", valor_centavos: 12740 }],
    });
    expect(r.total_centavos).toBe(12740);
  });

  it("exige frentista e bico do combustível certo", async () => {
    expect(await deveFalhar(vender(pedro, { loja_id: posto, itens: [{ produto_id: gasolina, bico_id: bicoGasolina, valor_centavos: 1000 }], pagamentos: [{ forma: "pix", valor_centavos: 1000 }] }))).toMatch(/Escolha o frentista/);
    expect(await deveFalhar(vender(pedro, { loja_id: posto, funcionario_id: frentista, itens: [{ produto_id: gasolina, bico_id: bicoEtanol, valor_centavos: 1000 }], pagamentos: [{ forma: "pix", valor_centavos: 1000 }] }))).toMatch(/Escolha um bico de Gasolina comum/);
  });

  it("fechamento: esperado, diferença, totais por forma e acerto do frentista", async () => {
    const caixa = await valor<string>(pedro, "select id from public.caixas where loja_id = $1 and status = 'aberto'", [posto]);
    await valor(pedro, "select public.movimentar_caixa($1, 'suprimento', 2000, 'troco extra')", [caixa]);
    await valor(pedro, "select public.movimentar_caixa($1, 'sangria', 3000, 'cofre')", [caixa]);
    expect(await deveFalhar(valor(pedro, "select public.movimentar_caixa($1, 'sangria', 999999)", [caixa]))).toMatch(/Sangria maior/);

    // fundo 100,00 + dinheiro 50,00 + suprimento 20,00 − sangria 30,00 = 140,00
    const r = await valor<Record<string, unknown>>(pedro, "select public.fechar_caixa($1, 13950, 'faltou 50 centavos')", [caixa]);
    expect(r).toMatchObject({
      dinheiro_esperado: 14000,
      contado: 13950,
      diferenca: -50,
      vendas: 2,
      total_vendido: 17740,
      por_forma: { pix: 0, dinheiro: 5000, debito: 0, credito: 12740, prazo: 0 },
      suprimentos: 2000,
      sangrias: 3000,
      deixado: 13950, // sem informar, fica tudo na gaveta
    });
    expect(r.por_funcionario).toEqual([
      { funcionario_id: frentista, nome: "Zé Frentista", vendas: 2, total: 17740, litros: 28.203, abastecimentos: 2, por_forma: { dinheiro: 5000, credito: 12740 } },
    ]);
    expect(await deveFalhar(valor(pedro, "select public.fechar_caixa($1, 0)", [caixa]))).toMatch(/já foi fechado/);
    expect(Number(await valor(pedro, "select public.sugestao_fundo($1)", [posto]))).toBe(13950);
  });

  it("fechamento com retirada: o que fica na gaveta vira a sugestão do próximo fundo", async () => {
    const caixa = await abrirCaixa(pedro, posto, 13950);
    expect(await deveFalhar(valor(pedro, "select public.fechar_caixa($1, 13950, null, 20000)", [caixa]))).toMatch(/não pode ser maior/);
    const r = await valor<Record<string, unknown>>(pedro, "select public.fechar_caixa($1, 13950, null, 10000)", [caixa]);
    expect(r).toMatchObject({ contado: 13950, deixado: 10000, diferenca: 0 });
    expect(Number(await valor(pedro, "select public.sugestao_fundo($1)", [posto]))).toBe(10000);
    // Quem não é da loja não recebe nada
    expect(await valor(bruno, "select public.sugestao_fundo($1)", [posto])).toBeNull();
  });
});

describe("painel_hoje", () => {
  it("gerente vê a loja toda; operador só as próprias vendas e o próprio caixa", async () => {
    const todas = Number(await valor(gil, "select count(*) from public.vendas where loja_id = $1 and status = 'concluida'", [mercado]));
    const daOlivia = Number(await valor(gil, "select count(*) from public.vendas where loja_id = $1 and operador_id = $2", [mercado, olivia]));
    expect(todas).toBeGreaterThan(daOlivia);

    const g = await valor<Record<string, unknown>>(gil, "select public.painel_hoje($1)", [mercado]);
    expect(g).toMatchObject({ escopo: "loja", vendas: todas, ja_vendeu: true });
    const o = await valor<{ escopo: string; vendas: number; total: number; caixas_hoje: { operador: string; aberto: boolean }[]; ultimas: unknown[]; por_forma: Record<string, number> }>(
      olivia, "select public.painel_hoje($1)", [mercado]);
    expect(o.escopo).toBe("meu");
    expect(o.vendas).toBe(daOlivia);
    expect([...new Set(o.caixas_hoje.map((c) => c.operador))]).toEqual(["olivia"]);
    expect(o.caixas_hoje.filter((c) => c.aberto)).toHaveLength(1);
    expect(o.ultimas.length).toBe(Math.min(6, daOlivia));
    expect(Object.values(o.por_forma).reduce((a, b) => a + b, 0)).toBe(o.total);
  });

  it("posto: litros por combustível; outra loja não acessa", async () => {
    const p = await valor<{ combustiveis: { nome: string; litros: number }[] }>(pedro, "select public.painel_hoje($1)", [posto]);
    expect(p.combustiveis).toEqual([{ nome: "Gasolina comum", litros: 28.203, total: 17740 }]);
    expect(await deveFalhar(valor(bruno, "select public.painel_hoje($1)", [posto]))).toMatch(/não tem acesso/);
  });
});
