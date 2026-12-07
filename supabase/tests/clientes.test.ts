/**
 * Clientes e fiado (3C): cadastro com CPF/CNPJ conferido, limite de crédito,
 * saldo (compras a prazo − recebimentos), recebimento no caixa aberto,
 * estorno, extrato e painel ("A prazo em aberto", "Entregas hoje").
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { validarCNPJ, validarCPF } from "@/lib/br";
import { como, comoAdmin, criarBanco, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let ana: string; // dona
let gil: string; // gerente
let olivia: string; // operadora
let carlos: string; // operador
let bruno: string; // outra loja
let dora: string; // dona da distribuidora
let mercado: string;
let distrib: string;
let arroz: string;
let caixaOlivia: string;
let caixaGil: string;

type Linha = Record<string, unknown>;
const valor = async <T = unknown>(user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => Object.values((await tx.query<Linha>(sql, params)).rows[0] ?? {})[0] as T);
const salvar = (user: string, c: Record<string, unknown>) => valor<string>(user, "select public.salvar_cliente($1::jsonb)", [JSON.stringify({ loja_id: mercado, ...c })]);
const vender = (user: string, venda: Record<string, unknown>) =>
  valor<{ venda_id: string; numero: number; aviso_credito: string | null }>(user, "select public.finalizar_venda($1::jsonb)", [
    JSON.stringify({ chave: randomUUID(), ...venda }),
  ]);
/** Venda de arroz (R$ 27,90 cada) a prazo para o cliente. */
const fiado = (user: string, cliente: string, qtd: number) =>
  vender(user, {
    loja_id: mercado,
    cliente_id: cliente,
    itens: [{ produto_id: arroz, quantidade: String(qtd) }],
    pagamentos: [{ forma: "prazo", valor_centavos: 2790 * qtd }],
  });
const receber = (user: string, cliente: string, forma: string, valorCentavos: number, extra: Record<string, unknown> = {}) =>
  valor<{ recebimento_id: string; numero: number; troco: number; saldo: number; caixa_numero: number; repetido: boolean }>(
    user,
    "select public.receber_cliente($1::jsonb)",
    [JSON.stringify({ loja_id: mercado, chave: randomUUID(), cliente_id: cliente, forma, valor_centavos: valorCentavos, ...extra })],
  );
const saldo = async (cliente: string) => Number((await db.query<{ s: string }>("select public._saldo_cliente($1) as s", [cliente])).rows[0].s);
const resumo = (user: string, caixa: string) => valor<Linha & { dinheiro_esperado: number; recebimentos: Linha }>(user, "select public.resumo_caixa($1)", [caixa]);
const listar = (user: string, busca: string | null = null, situacao = "ativos", loja = mercado) =>
  valor<{ clientes: number; devendo: number; total_aberto: number; tem_mais: boolean; linhas: Linha[] }>(
    user,
    "select public.listar_clientes($1, $2, $3, 50, 0)",
    [loja, busca, situacao],
  );

beforeAll(async () => {
  db = await criarBanco();
  [ana, gil, olivia, carlos, bruno, dora] = await Promise.all(["ana", "gil", "olivia", "carlos", "bruno", "dora"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)));
  mercado = await valor<string>(ana, "select public.criar_loja('Mercadinho', 'comercio')");
  distrib = await valor<string>(dora, "select public.criar_loja('Distribuidora', 'distribuidora')");
  await valor(bruno, "select public.criar_loja('Loja do Bruno', 'comercio')");
  await comoAdmin(db, (tx) =>
    tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'gerente'), ($1, $3, 'operador'), ($1, $4, 'operador')", [mercado, gil, olivia, carlos]),
  );
  arroz = (await db.query<{ id: string }>("select id from public.produtos where loja_id = $1 and nome = 'Arroz branco tipo 1 5 kg'", [mercado])).rows[0].id;
  await db.query("update public.produtos set estoque = 500, estoque_contado_em = now() where loja_id = $1", [mercado]);
  caixaOlivia = await valor<string>(olivia, "select public.abrir_caixa($1, 10000)", [mercado]);
  caixaGil = await valor<string>(gil, "select public.abrir_caixa($1, 0)", [mercado]);
}, 60_000);

describe("documento (CPF/CNPJ)", () => {
  it("o banco confere os dígitos igual ao app, inclusive CNPJ alfanumérico", async () => {
    const amostra = ["52998224725", "11144477735", "52998224724", "11111111111", "11222333000181", "11222333000180", "12ABC34501DE35", "12ABC34501DE36", "00000000000000"];
    // e uns aleatórios, para pegar diferença de algoritmo
    for (let i = 0; i < 40; i++) amostra.push(String(Math.floor(Math.random() * 1e11)).padStart(11, "0"));
    for (let i = 0; i < 40; i++) amostra.push(String(Math.floor(Math.random() * 1e14)).padStart(14, "0"));
    for (const doc of amostra) {
      const banco = (await db.query<{ ok: boolean }>("select public._documento_valido($1) as ok", [doc])).rows[0].ok;
      expect(banco, doc).toBe(doc.length === 11 ? validarCPF(doc) : validarCNPJ(doc));
    }
    expect(validarCNPJ("12ABC34501DE35")).toBe(true);
  });
});

describe("cadastro", () => {
  it("operador cadastra no balcão com CPF formatado; o banco guarda só os números", async () => {
    const id = await salvar(olivia, { nome: "  Dona   Maria  ", documento: "529.982.247-25", telefone: "(11) 98765-4321", endereco: "Rua A, 10" });
    const c = (await db.query<Linha>("select nome, documento, telefone, ativo, limite_credito_centavos from public.clientes where id = $1", [id])).rows[0];
    expect(c).toEqual({ nome: "Dona Maria", documento: "52998224725", telefone: "11987654321", ativo: true, limite_credito_centavos: null });
  });

  it("recusa CPF errado, documento repetido e telefone inválido", async () => {
    expect(await deveFalhar(salvar(olivia, { nome: "Fulano", documento: "529.982.247-24" }))).toMatch(/CPF ou CNPJ inválido/);
    expect(await deveFalhar(salvar(olivia, { nome: "Outra Maria", documento: "52998224725" }))).toMatch(/já é do cliente "Dona Maria"/);
    expect(await deveFalhar(salvar(olivia, { nome: "Fulano", telefone: "1234" }))).toMatch(/Telefone inválido/);
    expect(await deveFalhar(salvar(olivia, { nome: "F" }))).toMatch(/Informe o nome/);
    // CNPJ alfanumérico (a partir de julho/2026)
    await salvar(olivia, { nome: "Empresa Nova Ltda", documento: "12.ABC.345/01DE-35" });
  });

  it("ninguém grava direto na tabela: só pela função", async () => {
    expect(await deveFalhar(como(db, olivia, (tx) => tx.query("insert into public.clientes (loja_id, nome) values ($1, 'Direto')", [mercado])))).toMatch(
      /permission denied/,
    );
    expect(await deveFalhar(como(db, ana, (tx) => tx.query("update public.clientes set limite_credito_centavos = 0")))).toMatch(/permission denied/);
    expect(await deveFalhar(como(db, ana, (tx) => tx.query("delete from public.clientes")))).toMatch(/permission denied/);
  });

  it("limite de crédito e desativar: só gerente/dono", async () => {
    expect(await deveFalhar(salvar(olivia, { nome: "Zé", limite_credito_centavos: 5000 }))).toMatch(/Só gerente ou dono define o limite/);
    const ze = await salvar(gil, { nome: "Zé", limite_credito_centavos: 5000 });
    // operador edita os dados sem mexer no limite (o campo nem vai)
    await salvar(olivia, { id: ze, nome: "Zé da Silva", telefone: "11912345678" });
    expect((await db.query<Linha>("select nome, limite_credito_centavos as l from public.clientes where id = $1", [ze])).rows[0]).toEqual({ nome: "Zé da Silva", l: 5000 });
    expect(await deveFalhar(salvar(olivia, { id: ze, nome: "Zé da Silva", limite_credito_centavos: 99999 }))).toMatch(/Só gerente ou dono/);
    expect(await deveFalhar(salvar(olivia, { id: ze, nome: "Zé da Silva", ativo: false }))).toMatch(/Só gerente ou dono desativa/);
    // outra loja não acessa
    expect(await deveFalhar(salvar(bruno, { id: ze, nome: "Hack" }))).toMatch(/não tem acesso/);
  });
});

describe("fiado", () => {
  let maria: string;

  beforeAll(async () => {
    maria = await salvar(gil, { nome: "Maria Fiado", limite_credito_centavos: 10000 }); // R$ 100,00
  });

  it("venda a prazo dentro do limite passa; acima do limite, operador é barrado e gerente passa com aviso", async () => {
    const v1 = await fiado(olivia, maria, 2); // R$ 55,80
    expect(v1.aviso_credito).toBeNull();
    expect(await saldo(maria)).toBe(5580);

    const msg = await deveFalhar(fiado(olivia, maria, 2)); // iria a R$ 111,60
    expect(msg).toMatch(/Passa do limite de crédito de Maria Fiado \(limite R\$ 100,00; já devia R\$ 55,80\)\. Peça a um gerente\./);
    expect(await saldo(maria)).toBe(5580); // nada foi gravado

    const v2 = await fiado(gil, maria, 2);
    expect(v2.aviso_credito).toMatch(/Passa do limite de crédito de Maria Fiado/);
    expect(await saldo(maria)).toBe(11160);

    // limite zero: não compra a prazo
    const semCredito = await salvar(gil, { nome: "Sem Crédito", limite_credito_centavos: 0 });
    expect(await deveFalhar(fiado(olivia, semCredito, 1))).toMatch(/não tem crédito liberado/);
    // sem limite (nulo): passa
    const livre = await salvar(olivia, { nome: "Cliente Livre" });
    await fiado(olivia, livre, 10);
  });

  it("recebe no caixa aberto de quem recebe, com troco; saldo cai e o caixa conta", async () => {
    const antes = await resumo(olivia, caixaOlivia);
    const r = await receber(olivia, maria, "dinheiro", 5000, { recebido_centavos: 6000, observacao: "pagou parte" });
    expect(r).toMatchObject({ troco: 1000, saldo: 6160, repetido: false });
    expect(await saldo(maria)).toBe(6160);

    const depois = await resumo(olivia, caixaOlivia);
    expect(depois.dinheiro_esperado - antes.dinheiro_esperado).toBe(5000);
    expect(depois.recebimentos).toEqual({ quantidade: 1, total: 5000, por_forma: { dinheiro: 5000 } });
    // recebimento não é venda
    expect(depois.total_vendido).toBe(antes.total_vendido);

    // Pix: entra no caixa, mas não no dinheiro da gaveta
    await receber(olivia, maria, "pix", 1160);
    const pix = await resumo(olivia, caixaOlivia);
    expect(pix.dinheiro_esperado).toBe(depois.dinheiro_esperado);
    expect(pix.recebimentos).toEqual({ quantidade: 2, total: 6160, por_forma: { dinheiro: 5000, pix: 1160 } });
    expect(await saldo(maria)).toBe(5000);
  });

  it("a mesma chave não recebe duas vezes (internet caiu e tentou de novo)", async () => {
    const chave = randomUUID();
    const a = await receber(olivia, maria, "pix", 1000, { chave });
    const b = await receber(olivia, maria, "pix", 1000, { chave });
    expect(b).toMatchObject({ recebimento_id: a.recebimento_id, repetido: true, saldo: 4000 });
    expect(await saldo(maria)).toBe(4000);
  });

  it("recusa: sem caixa aberto, valor acima do saldo, a prazo, recebido menor", async () => {
    expect(await deveFalhar(receber(carlos, maria, "pix", 100))).toMatch(/Abra o seu caixa/);
    expect(await deveFalhar(receber(olivia, maria, "pix", 4001))).toMatch(/O valor passa do que Maria Fiado deve \(R\$ 40,00\)/);
    expect(await deveFalhar(receber(olivia, maria, "prazo", 100))).toMatch(/Escolha como o cliente está pagando/);
    expect(await deveFalhar(receber(olivia, maria, "dinheiro", 1000, { recebido_centavos: 500 }))).toMatch(/recebido menor/);
    const quite = await salvar(olivia, { nome: "Sem Dívida" });
    expect(await deveFalhar(receber(olivia, quite, "pix", 100))).toMatch(/não tem nada em aberto/);
    expect(await deveFalhar(receber(bruno, maria, "pix", 100))).toMatch(/não tem acesso/);
  });

  it("venda a prazo cancelada sai da conta do cliente", async () => {
    const cli = await salvar(olivia, { nome: "Cancela Conta" });
    const v = await fiado(olivia, cli, 3);
    expect(await saldo(cli)).toBe(8370);
    await valor(olivia, "select public.cancelar_venda($1, 'Cliente desistiu', true)", [v.venda_id]);
    expect(await saldo(cli)).toBe(0);
  });

  it("estorno: motivo obrigatório, operador só do próprio caixa, gerente qualquer; o valor volta para a conta", async () => {
    const r = await receber(olivia, maria, "dinheiro", 1000);
    const esperadoAntes = (await resumo(olivia, caixaOlivia)).dinheiro_esperado;
    const estornar = (user: string, motivo = "Lançado no cliente errado") => valor<Linha>(user, "select public.estornar_recebimento($1, $2)", [r.recebimento_id, motivo]);

    expect(await deveFalhar(estornar(olivia, " "))).toMatch(/Informe o motivo/);
    expect(await deveFalhar(estornar(carlos))).toMatch(/só pode estornar recebimentos do seu caixa/);
    expect(await estornar(gil)).toMatchObject({ valor: 1000, saldo: 4000 });
    expect(await deveFalhar(estornar(gil))).toMatch(/já foi estornado/);
    expect((await resumo(olivia, caixaOlivia)).dinheiro_esperado).toBe(esperadoAntes - 1000);
  });

  it("caixa fechado: o estorno é recusado (o fechamento nunca muda)", async () => {
    const r = await receber(gil, maria, "pix", 500);
    await valor(gil, "select public.fechar_caixa($1, 0)", [caixaGil]);
    expect(await deveFalhar(valor(gil, "select public.estornar_recebimento($1, 'errado')", [r.recebimento_id]))).toMatch(/já foi fechado/);
    const fechado = (await db.query<{ resumo: Linha }>("select resumo from public.caixas where id = $1", [caixaGil])).rows[0].resumo;
    expect(fechado.recebimentos).toEqual({ quantidade: 1, total: 500, por_forma: { pix: 500 } });
  });

  it("não desativa cliente que deve; depois de quitar, desativa", async () => {
    const msg = await deveFalhar(salvar(gil, { id: maria, nome: "Maria Fiado", ativo: false }));
    expect(msg).toMatch(/Maria Fiado ainda deve R\$ 35,00\. Receba antes de desativar\./);
    await receber(olivia, maria, "pix", 3500);
    await salvar(gil, { id: maria, nome: "Maria Fiado", ativo: false });
    expect((await listar(olivia, "Maria Fiado", "inativos")).clientes).toBe(1);
  });

  it("extrato: compras a prazo e recebimentos, com cancelados e estornados marcados", async () => {
    const ext = await valor<{ saldo: number; comprado: number; pago: number; linhas: Linha[] }>(olivia, "select public.extrato_cliente($1)", [maria]);
    expect(ext.saldo).toBe(0);
    expect(ext.comprado).toBe(11160);
    expect(ext.pago).toBe(11160);
    const tipos = ext.linhas.map((l) => `${l.tipo}:${l.valor}${l.anulado ? ":anulado" : ""}`);
    expect(tipos).toEqual(["recebimento:3500", "recebimento:500", "recebimento:1000:anulado", "recebimento:1000", "recebimento:1160", "recebimento:5000", "venda:5580", "venda:5580"]);
    const estornado = ext.linhas.find((l) => l.anulado)!;
    expect(estornado).toMatchObject({ anulado_por: "gil", motivo: "Lançado no cliente errado", forma: "dinheiro", por: "olivia" });
    expect(await deveFalhar(valor(bruno, "select public.extrato_cliente($1)", [maria]))).toMatch(/Cliente não encontrado/);
  });
});

describe("lista e painel", () => {
  it("lista com saldo; filtro 'devendo' e totais batem com o painel", async () => {
    const devendo = await listar(gil, null, "devendo");
    expect(devendo.linhas.every((l) => Number(l.saldo) > 0)).toBe(true);
    const saldos = devendo.linhas.map((l) => Number(l.saldo));
    expect(saldos).toEqual([...saldos].sort((a, b) => b - a)); // maior dívida primeiro
    expect(devendo.total_aberto).toBe(saldos.reduce((a, b) => a + b, 0));
    expect(devendo.devendo).toBe(devendo.linhas.length);

    const painel = await valor<{ a_prazo: { total: number; clientes: number } | null }>(ana, "select public.painel_hoje($1)", [mercado]);
    expect(painel.a_prazo).toEqual({ total: devendo.total_aberto, clientes: devendo.devendo });
    // operador não vê o total da loja
    expect((await valor<Linha>(olivia, "select public.painel_hoje($1)", [mercado])).a_prazo).toBeNull();
    expect(await deveFalhar(listar(bruno))).toMatch(/não tem acesso/);
  });

  it("busca por nome, telefone ou CPF (com ou sem pontuação)", async () => {
    expect((await listar(olivia, "maria")).linhas.map((l) => l.nome)).toEqual(["Dona Maria"]);
    expect((await listar(olivia, "529.982")).linhas.map((l) => l.nome)).toEqual(["Dona Maria"]);
    expect((await listar(olivia, "98765")).linhas.map((l) => l.nome)).toEqual(["Dona Maria"]);
    expect((await listar(olivia, "50%")).clientes).toBe(0); // curinga não vira "tudo"
  });

  it("painel: recebido hoje e, na distribuidora, entregas de hoje com as taxas", async () => {
    const p = await valor<{ recebido_hoje: { quantidade: number; total: number } }>(ana, "select public.painel_hoje($1)", [mercado]);
    // olivia: 5000 + 1160 + 1000 (+ 1000 estornado, não conta) + 3500; gil: 500
    expect(p.recebido_hoje).toEqual({ quantidade: 5, total: 11160 });

    await valor(dora, "select public.abrir_caixa($1, 0)", [distrib]);
    const bar = await valor<string>(dora, "select public.salvar_cliente($1::jsonb)", [JSON.stringify({ loja_id: distrib, nome: "Bar do Zé", endereco: "Rua A, 10" })]);
    const prod = (await db.query<{ id: string; preco: string }>("select id, preco_centavos as preco from public.produtos where loja_id = $1 and not combustivel order by nome limit 1", [distrib])).rows[0];
    const preco = Number(prod.preco);
    const entregar = (taxa: number) =>
      vender(dora, {
        loja_id: distrib,
        cliente_id: bar,
        itens: [{ produto_id: prod.id, quantidade: "1" }],
        entrega: { ativa: true, taxa_centavos: taxa },
        pagamentos: [{ forma: "pix", valor_centavos: preco + taxa }],
      });
    await entregar(500);
    const cancelada = await entregar(700);
    await valor(dora, "select public.cancelar_venda($1, 'Cliente desistiu', true)", [cancelada.venda_id]);
    await vender(dora, { loja_id: distrib, itens: [{ produto_id: prod.id, quantidade: "1" }], pagamentos: [{ forma: "pix", valor_centavos: preco }] });

    const pd = await valor<{ entregas: Linha }>(dora, "select public.painel_hoje($1)", [distrib]);
    expect(pd.entregas).toEqual({ vendas: 1, total: preco + 500, taxas: 500 });
  });
});
