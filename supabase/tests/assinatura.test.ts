/**
 * Etapa 4B: painel do administrador, planos, assinaturas e bloqueio.
 * Cadastro só pelo administrador, link do dono, loja travada até a 1ª
 * mensalidade, carência e bloqueio por atraso, liberar/bloquear/cortesia,
 * limites do plano garantidos no banco, reajuste e troca de plano, histórico.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarLoja, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let adm: string; // administrador do Balcão PDV
let ana: string; // vai ser a dona
let gil: string;
let olivia: string;
let rui: string;
let zeca: string; // sem nada
let planos: Record<string, string>;
let loja: string;
let token: string;

type Linha = Record<string, unknown>;
type Situacao = {
  status: string;
  operante: boolean;
  motivo?: string;
  vencimento?: string | null;
  valor?: number | null;
  dias_atraso?: number;
  dias_para_bloqueio?: number;
  dias_para_vencer?: number;
  avisar?: boolean;
  ate?: string | null;
  proxima?: { vencimento: string; valor: number };
};

const valor = async <T = unknown>(user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => Object.values((await tx.query<Linha>(sql, params)).rows[0] ?? {})[0] as T);
const sql = async <T = Linha>(q: string, params: unknown[] = []) => (await db.query<T>(q, params)).rows; // como servidor
const situacao = async (lojaId = loja) => (await sql<{ s: Situacao }>("select public._situacao_loja($1) as s", [lojaId]))[0].s;
const acao = (acaoNome: string, p: Record<string, unknown> = {}, obs: string | null = "teste", user = adm, lojaId = loja) =>
  valor<Situacao>(user, "select public.admin_acao_loja($1, $2, $3::jsonb, $4)", [lojaId, acaoNome, JSON.stringify(p), obs]);
const hoje = async () => (await sql<{ d: string }>("select public._hoje_sp()::text as d"))[0].d;
const somarDias = async (dias: number) => (await sql<{ d: string }>("select (public._hoje_sp() + $1::int)::text as d", [dias]))[0].d;
const abrirCaixa = (user: string, lojaId = loja) => valor<string>(user, "select public.abrir_caixa($1, 10000)", [lojaId]);
const mensalidades = (lojaId = loja) =>
  sql<{ id: string; vencimento: string; status: string; valor_centavos: number; desconto_centavos: number; plano_nome: string }>(
    "select id, vencimento::text, status::text, valor_centavos::int, desconto_centavos::int, plano_nome from public.mensalidades where loja_id = $1 order by vencimento",
    [lojaId],
  );
const abertaMaisAntiga = async () => (await mensalidades()).find((m) => m.status === "aberta")!;

const cadastro = (extra: Record<string, unknown> = {}) => ({
  nome: "Mercadinho do Teste",
  segmento: "comercio",
  dono_nome: "Ana Souza",
  dono_email: "Ana@Exemplo.com",
  dono_whatsapp: "(11) 98765-4321",
  dono_documento: "529.982.247-25",
  plano_id: planos.Essencial,
  dia_vencimento: 10,
  ...extra,
});
const cadastrar = (p: Record<string, unknown>, user = adm) =>
  valor<{ loja_id: string; token: string; expira_em: string }>(user, "select public.admin_cadastrar_loja($1::jsonb)", [JSON.stringify(p)]);

beforeAll(async () => {
  db = await criarBanco();
  [adm, ana, gil, olivia, rui, zeca] = await Promise.all(
    ["adm", "ana", "gil", "olivia", "rui", "zeca"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)),
  );
  await comoAdmin(db, (tx) => tx.query("insert into public.saas_admins (user_id) values ($1)", [adm]));
  planos = Object.fromEntries((await sql<{ nome: string; id: string }>("select nome, id from public.planos")).map((p) => [p.nome, p.id]));
}, 60_000);

describe("cadastro da loja", () => {
  it("só o administrador vê o painel e cadastra loja", async () => {
    expect(await deveFalhar(valor(zeca, "select public.admin_painel()"))).toMatch(/Só o administrador/);
    expect(await deveFalhar(cadastrar(cadastro(), zeca))).toMatch(/Só o administrador/);
    expect(await deveFalhar(valor(null, "select public.admin_painel()"))).toMatch(/permission denied/);
  });

  it("confere plano, segmento, documento e observação", async () => {
    expect(await deveFalhar(cadastrar(cadastro({ plano_id: planos.Posto })))).toMatch(/não vale para esse tipo de loja/);
    expect(await deveFalhar(cadastrar(cadastro({ dono_documento: "111.111.111-11" })))).toMatch(/CPF ou CNPJ do dono inválido/);
    expect(await deveFalhar(cadastrar(cadastro({ dono_whatsapp: "123" })))).toMatch(/WhatsApp do dono inválido/);
    expect(await deveFalhar(cadastrar(cadastro({ dia_vencimento: 31 })))).toMatch(/de 1 a 28/);
    expect(await deveFalhar(cadastrar(cadastro({ valor_centavos: 7990 })))).toMatch(/escreva uma observação/);
    expect(await deveFalhar(cadastrar(cadastro({ desconto_centavos: 1000 })))).toMatch(/escreva uma observação/);
  });

  it("cria a loja sem dono, com a 1ª mensalidade vencendo hoje e o link do dono", async () => {
    const r = await cadastrar(cadastro());
    loja = r.loja_id;
    token = r.token;
    expect(token).toHaveLength(64);
    expect(await sql("select count(*)::int as n from public.membros where loja_id = $1", [loja])).toEqual([{ n: 0 }]);
    // sem pedir, a loja nasce sem produtos de exemplo
    expect(await sql("select count(*)::int as n from public.produtos where loja_id = $1", [loja])).toEqual([{ n: 0 }]);
    const [a] = await sql("select dono_email, dono_whatsapp, dono_documento, valor_centavos::int as valor, valor_personalizado from public.assinaturas where loja_id = $1", [loja]);
    expect(a).toEqual({ dono_email: "ana@exemplo.com", dono_whatsapp: "11987654321", dono_documento: "52998224725", valor: 9990, valor_personalizado: false });
    const ms = await mensalidades();
    expect(ms).toEqual([expect.objectContaining({ vencimento: await hoje(), status: "aberta", valor_centavos: 9990, plano_nome: "Essencial" })]);
    // loja nova: travada até pagar a 1ª mensalidade
    expect(await situacao()).toMatchObject({ status: "aguardando", operante: false });
    const [h] = await sql("select acao, feito_por from public.assinatura_historico where loja_id = $1", [loja]);
    expect(h).toEqual({ acao: "cadastro", feito_por: adm });
  });

  it("gerar mensalidades de novo não duplica", async () => {
    await sql("select public._gerar_mensalidades()");
    await sql("select public._gerar_mensalidades($1)", [loja]);
    expect(await mensalidades()).toHaveLength(1);
  });
});

describe("link do dono", () => {
  it("mostra a loja (sem login) e a dona entra como dono", async () => {
    const v = await valor<Linha>(null, "select public.ver_convite($1)", [token]);
    expect(v).toMatchObject({ loja: "Mercadinho do Teste", papel: "dono", convidado_por: "Balcão PDV", situacao: "valido" });
    expect(await valor(ana, "select public.aceitar_convite($1)", [token])).toBe(loja);
    expect(await valor(ana, "select public.meu_papel($1)::text", [loja])).toBe("dono");
    expect(await deveFalhar(valor(gil, "select public.aceitar_convite($1)", [token]))).toMatch(/já foi usado. Peça um novo link ao Balcão PDV/);
  });

  it("novo link: o anterior deixa de valer; a loja não aceita um segundo dono", async () => {
    const novo = await valor<{ token: string }>(adm, "select public.admin_link_dono($1)", [loja]);
    expect(await deveFalhar(valor(gil, "select public.aceitar_convite($1)", [novo.token]))).toMatch(/já tem dono/);
    const outro = await valor<{ token: string }>(adm, "select public.admin_link_dono($1)", [loja]);
    expect((await valor<Linha>(null, "select public.ver_convite($1)", [novo.token])).situacao).toBe("cancelado");
    await sql("update public.convites set cancelado_em = now() where token_hash = public._hash_convite($1)", [outro.token]);
  });

  it("loja esperando a 1ª mensalidade: não abre caixa, mas o dono vê a assinatura", async () => {
    expect(await deveFalhar(abrirCaixa(ana))).toMatch(/primeira mensalidade/);
    const m = await valor<{ situacao: Situacao; mensalidades: unknown[]; assinatura: Linha }>(ana, "select public.minha_assinatura($1)", [loja]);
    expect(m.situacao.status).toBe("aguardando");
    expect(m.mensalidades).toHaveLength(1);
    expect(m.assinatura).toMatchObject({ plano: "Essencial", valor: 9990, max_caixas: 1, max_usuarios: 3 });
  });
});

describe("pagamento, atraso e bloqueio", () => {
  it("pagamento registrado pelo administrador (com observação) libera a loja", async () => {
    const m = await abertaMaisAntiga();
    expect(await deveFalhar(acao("registrar_pagamento", { mensalidade_id: m.id, forma: "pix" }, ""))).toMatch(/observação/);
    const s = await acao("registrar_pagamento", { mensalidade_id: m.id, forma: "pix" }, "Pix recebido no banco");
    expect(s).toMatchObject({ status: "em_dia", operante: true });
    expect(await abrirCaixa(ana)).toBeTruthy();
    const [h] = await sql("select acao, observacao, feito_por from public.assinatura_historico where loja_id = $1 order by id desc limit 1", [loja]);
    expect(h).toEqual({ acao: "registrar_pagamento", observacao: "Pix recebido no banco", feito_por: adm });
  });

  it("avisa 3 dias antes do vencimento", async () => {
    const venc = await somarDias(2);
    await sql(
      "insert into public.mensalidades (loja_id, vencimento, ciclo, plano_nome, valor_bruto_centavos, valor_centavos) values ($1, $2, 'mensal', 'Essencial', 9990, 9990)",
      [loja, venc],
    );
    expect(await situacao()).toMatchObject({ status: "em_dia", avisar: true, dias_para_vencer: 2, vencimento: venc });
    await sql("update public.mensalidades set vencimento = public._hoje_sp() + 5 where loja_id = $1 and status = 'aberta'", [loja]);
    expect(await situacao()).toMatchObject({ status: "em_dia", avisar: false });
  });

  it("vencida: funciona durante a carência e bloqueia com 7 dias de atraso", async () => {
    await sql("update public.mensalidades set vencimento = public._hoje_sp() - 3 where loja_id = $1 and status = 'aberta'", [loja]);
    expect(await situacao()).toMatchObject({ status: "vencida", operante: true, dias_atraso: 3, dias_para_bloqueio: 4 });
    await sql("update public.mensalidades set vencimento = public._hoje_sp() - 7 where loja_id = $1 and status = 'aberta'", [loja]);
    expect(await situacao()).toMatchObject({ status: "bloqueada", motivo: "atraso", operante: false });
    expect(await deveFalhar(abrirCaixa(ana))).toMatch(/mensalidade em atraso/);
    expect(await deveFalhar(valor(ana, "select public.criar_convite($1, 'operador')", [loja]))).toMatch(/mensalidade em atraso/);
    // o dono continua vendo a assinatura para pagar
    expect((await valor<{ situacao: Situacao }>(ana, "select public.minha_assinatura($1)", [loja])).situacao.status).toBe("bloqueada");
  });

  it("carência configurável no painel", async () => {
    expect(await deveFalhar(valor(zeca, "select public.admin_salvar_config($1::jsonb)", [JSON.stringify({ carencia_dias: 10 })]))).toMatch(/Só o administrador/);
    await valor(adm, "select public.admin_salvar_config($1::jsonb)", [JSON.stringify({ carencia_dias: 10, whatsapp_comercial: "(11) 99999-0000" })]);
    expect(await situacao()).toMatchObject({ status: "vencida", dias_para_bloqueio: 3 });
    expect(await valor(null, "select public.contato_comercial()")).toBe("5511999990000");
    await valor(adm, "select public.admin_salvar_config($1::jsonb)", [JSON.stringify({ carencia_dias: 7, whatsapp_comercial: "5511999990000" })]);
    expect(await situacao()).toMatchObject({ status: "bloqueada" });
  });

  it("liberar (sem prazo) e voltar às regras normais", async () => {
    expect(await deveFalhar(acao("liberar", {}, null))).toMatch(/observação/);
    expect(await acao("liberar", {}, "Vai pagar amanhã")).toMatchObject({ status: "liberada", operante: true, ate: null });
    expect(await acao("regras_normais", {}, "Não pagou")).toMatchObject({ status: "bloqueada", motivo: "atraso" });
    expect(await acao("liberar", { ate: await somarDias(2) }, "Prazo de 2 dias")).toMatchObject({ status: "liberada", ate: await somarDias(2) });
    await acao("regras_normais", {}, "fim do teste");
  });

  it("bloquear na hora, mesmo em dia", async () => {
    const m = await abertaMaisAntiga();
    await acao("registrar_pagamento", { mensalidade_id: m.id, forma: "boleto" }, "Pagou");
    expect(await situacao()).toMatchObject({ status: "em_dia" });
    expect(await acao("bloquear", {}, "Pedido do dono")).toMatchObject({ status: "bloqueada", motivo: "manual", operante: false });
    expect(await deveFalhar(valor(ana, "select public.criar_convite($1, 'operador')", [loja]))).toMatch(/Fale com o Balcão PDV/);
    expect(await acao("liberar", {}, "Voltou")).toMatchObject({ status: "liberada" });
    await acao("regras_normais", {}, "normal");
    expect(await situacao()).toMatchObject({ status: "em_dia" });
  });
});

describe("limites do plano (no banco)", () => {
  it("Essencial: 1 caixa aberto", async () => {
    await comoAdmin(db, (tx) => tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'operador')", [loja, gil]));
    const msg = await deveFalhar(abrirCaixa(gil));
    expect(msg).toBe("Seu plano permite até 1 caixa aberto. Fale com o Balcão PDV para mudar de plano.");
  });

  it("Essencial: até 3 usuários, contando convites esperando resposta", async () => {
    // ana + gil = 2; 1 convite = 3
    await valor(ana, "select public.criar_convite($1, 'operador')", [loja]);
    expect(await deveFalhar(valor(ana, "select public.criar_convite($1, 'operador')", [loja]))).toMatch(/até 3 usuários com acesso/);
    // nem pelo caminho direto: 3 ativos e o 4º é recusado
    await comoAdmin(db, (tx) => tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'operador')", [loja, olivia]));
    expect(await deveFalhar(comoAdmin(db, (tx) => tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'operador')", [loja, rui])))).toMatch(
      /até 3 usuários com acesso/,
    );
    // reativar também conta
    await comoAdmin(db, (tx) => tx.query("update public.membros set ativo = false where loja_id = $1 and user_id = $2", [loja, olivia]));
    await comoAdmin(db, (tx) => tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'operador')", [loja, rui]));
    expect(await deveFalhar(comoAdmin(db, (tx) => tx.query("update public.membros set ativo = true where loja_id = $1 and user_id = $2", [loja, olivia])))).toMatch(
      /até 3 usuários/,
    );
  });

  it("loja sem assinatura (antiga) e loja de demonstração: sem limite e sempre liberadas", async () => {
    const antiga = await criarLoja(db, zeca, "Loja Antiga", "comercio");
    expect(await situacao(antiga)).toEqual({ status: "sem_cobranca", operante: true });
    const demo = await criarLoja(db, rui, "Demo", "comercio");
    await sql("update public.lojas set demo = true where id = $1", [demo]);
    await sql(
      `insert into public.assinaturas (loja_id, plano_id, valor_centavos, dia_vencimento, dono_nome, dono_email, dono_whatsapp, dono_documento, bloqueada)
       values ($1, $2, 9990, 10, 'Rui', 'rui@exemplo.com', '11987654321', '52998224725', true)`,
      [demo, planos.Essencial],
    );
    expect(await situacao(demo)).toEqual({ status: "demo", operante: true });
    await abrirCaixa(rui, demo);
    await comoAdmin(db, (tx) => tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'operador')", [demo, gil]));
    expect(await abrirCaixa(gil, demo)).toBeTruthy(); // 2 caixas: o plano da demo não limita
    await sql("select public._gerar_mensalidades()");
    expect(await mensalidades(demo)).toHaveLength(0);
  });
});

describe("planos", () => {
  const essencial = (extra: Record<string, unknown>) => ({
    id: planos.Essencial,
    nome: "Essencial",
    descricao: "Loja pequena",
    valor_mensal: 9990,
    segmentos: ["comercio", "distribuidora"],
    max_caixas: 1,
    max_usuarios: 3,
    ativo: true,
    ...extra,
  });
  const salvar = (p: Record<string, unknown>, user = adm) => valor<string>(user, "select public.admin_salvar_plano($1::jsonb)", [JSON.stringify(p)]);
  const valorDaLoja = async (l = loja) => (await sql<{ v: number }>("select valor_centavos::int as v from public.assinaturas where loja_id = $1", [l]))[0].v;

  it("mudar o preço não mexe nas lojas, a não ser que o administrador escolha aplicar", async () => {
    expect(await deveFalhar(salvar(essencial({ valor_mensal: 10990 }), zeca))).toMatch(/Só o administrador/);
    expect(await deveFalhar(salvar(essencial({ valor_mensal: 10990 })))).toMatch(/observação/);
    await salvar(essencial({ valor_mensal: 10990, observacao: "Reajuste 2027" }));
    expect(await valorDaLoja()).toBe(9990);
    await salvar(essencial({ valor_mensal: 10990, aplicar_lojas: true, observacao: "Aplicar às lojas" }));
    expect(await valorDaLoja()).toBe(10990);
    const hist = await sql("select acao, detalhes->>'valor' as valor from public.assinatura_historico where loja_id = $1 and acao = 'reajuste_do_plano'", [loja]);
    expect(hist).toEqual([{ acao: "reajuste_do_plano", valor: "10990" }]);
    const [hp] = await sql("select acao, observacao, feito_por from public.assinatura_historico where plano_id = $1 order by id desc limit 1", [planos.Essencial]);
    expect(hp).toEqual({ acao: "plano_editado", observacao: "Aplicar às lojas", feito_por: adm });
  });

  it("valor personalizado não é reajustado pelo plano", async () => {
    await acao("mudar_valor", { valor: 8990 }, "Cliente piloto");
    await salvar(essencial({ valor_mensal: 11990, aplicar_lojas: true, observacao: "Novo reajuste" }));
    expect(await valorDaLoja()).toBe(8990);
    await acao("valor_do_plano", {}, "Volta ao valor do plano");
    expect(await valorDaLoja()).toBe(11990);
    await salvar(essencial({ valor_mensal: 9990, aplicar_lojas: true, observacao: "Volta ao preço" }));
  });

  it("plano desativado some para lojas novas, mas as lojas dele continuam", async () => {
    await salvar(essencial({ ativo: false, observacao: "Fora de linha" }));
    expect(await deveFalhar(cadastrar(cadastro({ nome: "Outra loja" })))).toMatch(/desativado/);
    expect((await situacao()).operante).toBe(true);
    await salvar(essencial({ ativo: true, observacao: "De volta" }));
  });

  it("cria plano novo; nome repetido é recusado", async () => {
    const id = await salvar({ nome: "Anual Plus", valor_mensal: 12990, valor_anual: 129900, segmentos: [], max_caixas: 2 });
    expect(id).toBeTruthy();
    expect(await deveFalhar(salvar({ nome: "anual plus", valor_mensal: 100, segmentos: [] }))).toMatch(/Já existe um plano/);
    const lista = await valor<{ planos: { nome: string; lojas: number }[] }>(adm, "select public.admin_planos()");
    expect(lista.planos.find((p) => p.nome === "Essencial")?.lojas).toBe(1);
  });

  it("trocar de plano vale a partir da próxima mensalidade (limites também)", async () => {
    await acao("trocar_plano", { plano_id: planos.Completo }, "Cresceu");
    expect(await deveFalhar(abrirCaixa(gil))).toMatch(/até 1 caixa aberto/); // ainda no Essencial
    // a próxima mensalidade chega: vencimento no dia de hoje, e a última paga foi há um mês
    await sql(
      "update public.assinaturas set dia_vencimento = least(28, extract(day from public._hoje_sp())::int) where loja_id = $1",
      [loja],
    );
    await sql("delete from public.mensalidades where loja_id = $1 and status = 'cancelada'", [loja]);
    await sql("update public.mensalidades set vencimento = vencimento - interval '1 month' where loja_id = $1", [loja]);
    await sql("select public._gerar_mensalidades($1)", [loja]);
    const ultima = (await mensalidades()).at(-1)!;
    expect(ultima).toMatchObject({ plano_nome: "Completo", valor_centavos: 14990, status: "aberta" });
    expect(await sql("select p.nome from public.assinaturas a join public.planos p on p.id = a.plano_id where a.loja_id = $1", [loja])).toEqual([{ nome: "Completo" }]);
    expect(await abrirCaixa(gil)).toBeTruthy(); // Completo: até 3 caixas
  });

  it("desconto por um número de mensalidades", async () => {
    await acao("desconto", { valor: 2000, meses: 1 }, "Indicação");
    const ultima = (await mensalidades()).at(-1)!;
    await sql("update public.mensalidades set vencimento = vencimento - interval '1 month' where loja_id = $1", [loja]);
    await sql("select public._gerar_mensalidades($1)", [loja]);
    const nova = (await mensalidades()).at(-1)!;
    expect(nova.id).not.toBe(ultima.id);
    expect(nova).toMatchObject({ desconto_centavos: 2000, valor_centavos: 12990 });
    expect(await sql("select desconto_centavos::int as d, desconto_meses as m from public.assinaturas where loja_id = $1", [loja])).toEqual([{ d: 0, m: null }]);
  });
});

describe("cortesia e painel", () => {
  it("cortesia: sem cobrança no período (as abertas do período são canceladas)", async () => {
    expect(await deveFalhar(acao("cortesia", { ate: await hoje() }, "Piloto"))).toMatch(/depois de hoje/);
    const s = await acao("cortesia", { ate: await somarDias(60) }, "Cliente piloto");
    expect(s).toMatchObject({ status: "cortesia", operante: true });
    expect((await mensalidades()).filter((m) => m.status === "aberta")).toHaveLength(0);
    await sql("select public._gerar_mensalidades($1)", [loja]);
    expect((await mensalidades()).filter((m) => m.status === "aberta")).toHaveLength(0);
  });

  it("loja piloto cadastrada com cortesia: 1ª mensalidade só depois da cortesia, sem travar", async () => {
    const r = await cadastrar(cadastro({ nome: "Posto Piloto", segmento: "posto", plano_id: planos.Posto, cortesia_ate: await somarDias(30) }));
    expect(await mensalidades(r.loja_id)).toHaveLength(0);
    expect(await situacao(r.loja_id)).toMatchObject({ status: "cortesia", operante: true });
  });

  it("painel: lojas com situação e totais por plano", async () => {
    const p = await valor<{ lojas: { nome: string; situacao: Situacao; plano: string | null }[]; por_plano: { nome: string; lojas: number }[]; recebido_meses: { total: number }[] }>(
      adm,
      "select public.admin_painel()",
    );
    expect(p.lojas.find((l) => l.nome === "Mercadinho do Teste")).toMatchObject({ plano: "Completo", situacao: { status: "cortesia" } });
    expect(p.lojas.find((l) => l.nome === "Loja Antiga")).toMatchObject({ plano: null, situacao: { status: "sem_cobranca" } });
    expect(p.por_plano.find((x) => x.nome === "Posto")?.lojas).toBe(1);
    expect(p.recebido_meses).toHaveLength(6);
    expect(p.recebido_meses.at(-1)!.total).toBeGreaterThan(0);
  });

  it("detalhe da loja: histórico com quem fez e observação; situação só para membros", async () => {
    const d = await valor<{ historico: { acao: string; por: string; observacao: string | null }[] }>(adm, "select public.admin_loja($1)", [loja]);
    expect(d.historico.find((h) => h.acao === "cortesia")).toMatchObject({ por: "adm", observacao: "Cliente piloto" });
    expect(d.historico.at(-1)).toMatchObject({ acao: "cadastro" });
    expect(await deveFalhar(valor(zeca, "select public.situacao_loja($1)", [loja]))).toMatch(/não tem acesso/);
    expect((await valor<Situacao & { whatsapp: string }>(gil, "select public.situacao_loja($1)", [loja])).whatsapp).toBe("5511999990000");
    expect(await deveFalhar(valor(gil, "select public.minha_assinatura($1)", [loja]))).toMatch(/Só o dono ou o gerente/);
  });
});

describe("configurações do painel", () => {
  const salvarConfig = (p: Record<string, unknown>) => valor(adm, "select public.admin_salvar_config($1::jsonb)", [JSON.stringify(p)]);
  const config = async () =>
    (await sql<{ carencia_dias: number; aviso_dias: number; antecedencia_dias: number; whatsapp_comercial: string | null }>(
      "select carencia_dias, aviso_dias, antecedencia_dias, whatsapp_comercial from public.saas_config",
    ))[0];
  /** Erro do banco com o campo errado no HINT (a tela destaca esse campo). */
  const erroDoCampo = async (p: Record<string, unknown>) => {
    try {
      await salvarConfig(p);
    } catch (e) {
      const { message, hint } = e as { message: string; hint?: string };
      return { message, hint };
    }
    throw new Error("Era esperado um erro, mas a operação foi aceita.");
  };

  it("salva os quatro campos de uma vez (o UPDATE tem WHERE: o Supabase recusa sem)", async () => {
    const antes = await config();
    await salvarConfig({ carencia_dias: 7, aviso_dias: 3, antecedencia_dias: 10, whatsapp_comercial: "(98) 98489-2566" });
    expect(await config()).toEqual({ carencia_dias: 7, aviso_dias: 3, antecedencia_dias: 10, whatsapp_comercial: "5598984892566" });
    expect(await valor(null, "select public.contato_comercial()")).toBe("5598984892566");
    await salvarConfig({ ...antes, whatsapp_comercial: antes.whatsapp_comercial });
  });

  it("diz qual campo está errado", async () => {
    expect(await erroDoCampo({ carencia_dias: 0 })).toEqual({ message: "Dias até bloquear: use um número de 1 a 60.", hint: "carenciaDias" });
    expect(await erroDoCampo({ carencia_dias: "sete" })).toMatchObject({ hint: "carenciaDias" });
    expect(await erroDoCampo({ aviso_dias: 16 })).toEqual({ message: "Avisar antes: use um número de 0 a 15.", hint: "avisoDias" });
    expect(await erroDoCampo({ antecedencia_dias: 31 })).toEqual({ message: "Gerar a cobrança: use um número de 1 a 30.", hint: "antecedenciaDias" });
    expect(await erroDoCampo({ whatsapp_comercial: "9898" })).toMatchObject({ hint: "whatsapp" });
    expect(await erroDoCampo({ whatsapp_comercial: "(01) 98484-2566" })).toMatchObject({ hint: "whatsapp" });
  });
});

describe("próxima mensalidade prevista", () => {
  it("tudo pago: mostra a próxima (data e valor) mesmo antes de a cobrança ser gerada", async () => {
    const r = await cadastrar(cadastro({ nome: "Mercadinho Próxima", dia_vencimento: 7 }));
    // com mensalidade em aberto, a situação mostra a aberta (não a prevista)
    expect((await situacao(r.loja_id)).proxima).toBeUndefined();
    for (const m of (await mensalidades(r.loja_id)).filter((x) => x.status === "aberta")) {
      await acao("registrar_pagamento", { mensalidade_id: m.id, forma: "pix" }, "Pix recebido", adm, r.loja_id);
    }
    const ultima = (await mensalidades(r.loja_id)).at(-1)!.vencimento;
    const [{ d: esperado }] = await sql<{ d: string }>("select public._dia_do_mes(($1::date + interval '1 month')::date, 7)::text as d", [ultima]);
    const s = await situacao(r.loja_id);
    expect(s).toMatchObject({ status: "em_dia", vencimento: null, proxima: { vencimento: esperado, valor: 9990 } });
    // o painel do administrador mostra a mesma data, marcada como prevista
    const painel = await valor<{ lojas: { id: string; proxima: unknown }[] }>(adm, "select public.admin_painel()");
    expect(painel.lojas.find((l) => l.id === r.loja_id)!.proxima).toEqual({ vencimento: esperado, valor: 9990, prevista: true });
  });

  it("cortesia: a próxima é no dia seguinte ao fim da cortesia, com o desconto", async () => {
    const fim = await somarDias(20);
    const r = await cadastrar(cadastro({ nome: "Posto Próxima", segmento: "posto", plano_id: planos.Posto, cortesia_ate: fim, desconto_centavos: 2000, observacao: "Piloto com desconto" }));
    const [{ d: diaSeguinte }] = await sql<{ d: string }>("select ($1::date + 1)::text as d", [fim]);
    expect(await situacao(r.loja_id)).toMatchObject({ status: "cortesia", proxima: { vencimento: diaSeguinte, valor: 17990 } });
  });
});
