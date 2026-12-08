/**
 * Etapa 4D: mensalidades pagas pelo Asaas. O banco decide o que cada situação
 * do pagamento faz: paga baixa (e libera a loja), estorno/contestação reabre e
 * gera alerta, cobrança apagada solta o vínculo. Tudo idempotente, e só o
 * servidor (service_role) chama as funções "_asaas".
 */
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let adm: string;
let ana: string; // dona
let gil: string; // gerente
let olivia: string; // operadora
let zeca: string; // sem loja
let planoEssencial: string;
let contador = 0;

type Linha = Record<string, unknown>;
type Resultado = { resultado: string; mensalidade_id?: string; loja_id?: string; apagar_no_asaas?: string | null };

const valor = async <T = unknown>(user: string | null, q: string, params: unknown[] = []) =>
  como(db, user, async (tx) => Object.values((await tx.query<Linha>(q, params)).rows[0] ?? {})[0] as T);
const sql = async <T = Linha>(q: string, params: unknown[] = []) => (await db.query<T>(q, params)).rows;
/** Como o servidor do Next.js (chave secreta = service_role). */
const servidor = async <T = unknown>(q: string, params: unknown[] = []) =>
  db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    return Object.values((await tx.query<Linha>(q, params)).rows[0] ?? {})[0] as T;
  });
const aplicar = (p: Record<string, unknown>) => servidor<Resultado>("select public._asaas_aplicar($1::jsonb)", [JSON.stringify(p)]);
const situacao = async (loja: string) => (await sql<{ s: { status: string; operante: boolean } }>("select public._situacao_loja($1) as s", [loja]))[0].s;
const mensalidade = async (id: string) =>
  (
    await sql<{ status: string; forma_pagamento: string | null; paga_pelo_asaas: boolean; valor_pago_centavos: number | null; comprovante_url: string | null; asaas_id: string | null; link_pagamento: string | null; observacao: string | null; paga_em: string | null }>(
      "select status::text, forma_pagamento, paga_pelo_asaas, valor_pago_centavos::int, comprovante_url, asaas_id, link_pagamento, observacao, paga_em::text from public.mensalidades where id = $1",
      [id],
    )
  )[0];
const alertas = async (loja: string | null) =>
  sql<{ tipo: string; resolvido_em: string | null }>(
    "select tipo, resolvido_em::text from public.saas_alertas where loja_id is not distinct from $1 order by id",
    [loja],
  );
const historico = async (loja: string, acao: string) =>
  Number((await sql<{ n: number }>("select count(*)::int as n from public.assinatura_historico where loja_id = $1 and acao = $2", [loja, acao]))[0].n);

/** Loja nova (travada até a 1ª mensalidade), com a 1ª mensalidade já gerada. */
async function novaLoja(): Promise<{ loja: string; m: string; token: string }> {
  contador += 1;
  const r = await valor<{ loja_id: string; token: string }>(adm, "select public.admin_cadastrar_loja($1::jsonb)", [
    JSON.stringify({
      nome: `Mercadinho Asaas ${contador}`,
      segmento: "comercio",
      dono_nome: "Ana Souza",
      dono_email: "ana@exemplo.com",
      dono_whatsapp: "11987654321",
      dono_documento: "52998224725",
      plano_id: planoEssencial,
      dia_vencimento: 10,
    }),
  ]);
  const [m] = await sql<{ id: string }>("select id from public.mensalidades where loja_id = $1 order by vencimento limit 1", [r.loja_id]);
  return { loja: r.loja_id, m: m.id, token: r.token };
}

const pago = (pid: string, ref: string, extra: Record<string, unknown> = {}) => ({
  pagamento_id: pid,
  referencia: ref,
  situacao: "paga",
  forma: "pix",
  valor_centavos: 9990,
  comprovante: `https://sandbox.asaas.com/comprovantes/${pid}`,
  ...extra,
});

beforeAll(async () => {
  db = await criarBanco();
  [adm, ana, gil, olivia, zeca] = await Promise.all(["adm", "ana", "gil", "olivia", "zeca"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)));
  await comoAdmin(db, (tx) => tx.query("insert into public.saas_admins (user_id) values ($1)", [adm]));
  planoEssencial = (await sql<{ id: string }>("select id from public.planos where nome = 'Essencial'"))[0].id;
}, 60_000);

describe("permissões", () => {
  it("só o servidor chama as funções do Asaas", async () => {
    const { m } = await novaLoja();
    for (const f of [
      ["select public._asaas_aplicar($1::jsonb)", [JSON.stringify(pago("pay_x", m))]],
      ["select public._asaas_dados_cobranca($1)", [m]],
      ["select public._asaas_salvar_cobranca($1, 'pay_x', 'https://x')", [m]],
      ["select public._asaas_registrar_evento('evt_x', 'PAYMENT_RECEIVED', 'pay_x', '{}'::jsonb)", []],
    ] as const) {
      expect(await deveFalhar(valor(adm, f[0], [...f[1]]))).toMatch(/permission denied/);
      expect(await deveFalhar(valor(null, f[0], [...f[1]]))).toMatch(/permission denied/);
    }
  });

  it("dono e gerente pagam a mensalidade; operador e estranho não", async () => {
    const { loja, m, token } = await novaLoja();
    expect(await valor(ana, "select public.aceitar_convite($1)", [token])).toBe(loja);
    await sql("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'gerente'), ($1, $3, 'operador')", [loja, gil, olivia]);
    expect(await valor<Linha>(ana, "select public.mensalidade_para_pagar($1)", [m])).toEqual({ loja_id: loja, status: "aberta" });
    expect(await valor<Linha>(gil, "select public.mensalidade_para_pagar($1)", [m])).toMatchObject({ loja_id: loja });
    expect(await deveFalhar(valor(olivia, "select public.mensalidade_para_pagar($1)", [m]))).toMatch(/Só o dono ou o gerente/);
    expect(await deveFalhar(valor(zeca, "select public.mensalidade_para_pagar($1)", [m]))).toMatch(/Só o dono ou o gerente/);
  });

  it("o servidor recebe os dados da cobrança (dono, loja, multa e juros)", async () => {
    const { loja, m } = await novaLoja();
    const d = await servidor<{ mensalidade: Linha; loja: Linha; cliente: Linha; config: Linha }>("select public._asaas_dados_cobranca($1)", [m]);
    expect(d.mensalidade).toMatchObject({ id: m, loja_id: loja, status: "aberta", asaas_id: null });
    expect(d.cliente).toMatchObject({ asaas_id: null, nome: "Ana Souza", email: "ana@exemplo.com", documento: "52998224725" });
    expect(d.config).toEqual({ multa: 0, juros: 0 });
    await servidor("select public._asaas_salvar_cliente($1, 'cus_1')", [loja]);
    expect((await servidor<{ cliente: Linha }>("select public._asaas_dados_cobranca($1)", [m])).cliente.asaas_id).toBe("cus_1");
  });
});

describe("pagamento pelo Asaas", () => {
  it("pago: baixa a mensalidade e libera a loja na hora; o mesmo aviso de novo não muda nada", async () => {
    const { loja, m } = await novaLoja();
    expect(await situacao(loja)).toMatchObject({ status: "aguardando", operante: false });
    expect(await servidor("select public._asaas_salvar_cobranca($1, 'pay_1', 'https://sandbox.asaas.com/i/1')", [m])).toBe(true);

    expect(await aplicar(pago("pay_1", m))).toMatchObject({ resultado: "baixada", mensalidade_id: m, loja_id: loja, apagar_no_asaas: null });
    expect(await mensalidade(m)).toMatchObject({
      status: "paga",
      forma_pagamento: "pix",
      paga_pelo_asaas: true,
      valor_pago_centavos: 9990,
      comprovante_url: "https://sandbox.asaas.com/comprovantes/pay_1",
    });
    expect(await situacao(loja)).toMatchObject({ status: "em_dia", operante: true });
    expect(await historico(loja, "pagamento_asaas")).toBe(1);

    expect((await aplicar(pago("pay_1", m))).resultado).toBe("ja_baixada");
    expect(await historico(loja, "pagamento_asaas")).toBe(1);
    // Mensalidade paga não aceita outra cobrança.
    expect(await servidor("select public._asaas_salvar_cobranca($1, 'pay_2', 'https://x')", [m])).toBe(false);
  });

  it("acha a mensalidade pela referência quando o vínculo não chegou a ser salvo", async () => {
    const { m } = await novaLoja();
    expect((await aplicar(pago("pay_sem_vinculo", m, { forma: "boleto" }))).resultado).toBe("baixada");
    expect(await mensalidade(m)).toMatchObject({ status: "paga", forma_pagamento: "boleto", asaas_id: "pay_sem_vinculo" });
  });

  it("cobrança antiga paga com outra mais nova aberta: avisa o servidor para apagar a nova", async () => {
    const { m } = await novaLoja();
    await servidor("select public._asaas_salvar_cobranca($1, 'pay_nova', 'https://x')", [m]);
    expect(await aplicar(pago("pay_antiga", m))).toMatchObject({ resultado: "baixada", apagar_no_asaas: "pay_nova" });
    expect((await mensalidade(m)).asaas_id).toBe("pay_antiga");
  });

  it("aviso de pagamento de dia anterior guarda a data do pagamento", async () => {
    const { m } = await novaLoja();
    await aplicar(pago("pay_ontem", m, { pago_em: "2026-12-01" }));
    expect((await mensalidade(m)).paga_em).toMatch(/^2026-12-01 1[45]:00:00/); // meio-dia em São Paulo, guardado em UTC
  });
});

describe("estorno, contestação e pagamento desfeito", () => {
  it("estorno: volta para em aberto, segue a regra normal e gera um alerta só", async () => {
    const { loja, m } = await novaLoja();
    await aplicar(pago("pay_e", m));
    expect((await situacao(loja)).operante).toBe(true);

    expect((await aplicar({ pagamento_id: "pay_e", referencia: m, situacao: "estornada", motivo: "estorno" })).resultado).toBe("reaberta");
    expect(await mensalidade(m)).toMatchObject({
      status: "aberta",
      paga_em: null,
      forma_pagamento: null,
      paga_pelo_asaas: false,
      comprovante_url: null,
      observacao: "Pagamento estornado",
    });
    // A 1ª mensalidade voltou a estar em aberto: loja travada de novo, como antes de pagar.
    expect(await situacao(loja)).toMatchObject({ status: "aguardando", operante: false });
    expect(await alertas(loja)).toEqual([{ tipo: "estorno", resolvido_em: null }]);
    expect(await historico(loja, "estorno_asaas")).toBe(1);

    expect((await aplicar({ pagamento_id: "pay_e", referencia: m, situacao: "estornada" })).resultado).toBe("ignorado");
    expect(await alertas(loja)).toHaveLength(1);
  });

  it("contestação no cartão: alerta de contestação; se a contestação cair, baixa de novo", async () => {
    const { loja, m } = await novaLoja();
    await aplicar(pago("pay_c", m, { forma: "cartao" }));
    await aplicar({ pagamento_id: "pay_c", referencia: m, situacao: "estornada", motivo: "contestacao" });
    expect(await mensalidade(m)).toMatchObject({ status: "aberta", observacao: "Pagamento contestado no cartão" });
    expect((await alertas(loja)).map((a) => a.tipo)).toEqual(["contestacao"]);

    expect((await aplicar(pago("pay_c", m, { forma: "cartao" }))).resultado).toBe("baixada");
    expect((await situacao(loja)).operante).toBe(true);
  });

  it("pagamento desfeito no Asaas (voltou a pendente) reabre com alerta", async () => {
    const { loja, m } = await novaLoja();
    await aplicar(pago("pay_d", m));
    expect((await aplicar({ pagamento_id: "pay_d", referencia: m, situacao: "aberta" })).resultado).toBe("reaberta");
    expect((await alertas(loja)).map((a) => a.tipo)).toEqual(["pagamento_desfeito"]);
  });

  it("estorno nunca desfaz um pagamento registrado à mão pelo administrador", async () => {
    const { loja, m } = await novaLoja();
    await servidor("select public._asaas_salvar_cobranca($1, 'pay_m', 'https://x')", [m]);
    await valor(adm, "select public.admin_acao_loja($1, 'registrar_pagamento', $2::jsonb, 'pagou em dinheiro')", [loja, JSON.stringify({ mensalidade_id: m, forma: "dinheiro" })]);
    expect((await aplicar({ pagamento_id: "pay_m", referencia: m, situacao: "estornada" })).resultado).toBe("ignorado");
    expect(await mensalidade(m)).toMatchObject({ status: "paga", forma_pagamento: "dinheiro" });
  });
});

describe("casos que precisam do administrador", () => {
  it("paga à mão e depois pelo Asaas: alerta de pagamento duplicado; a cobrança do Asaas entra na lista para apagar", async () => {
    const { loja, m } = await novaLoja();
    await servidor("select public._asaas_salvar_cobranca($1, 'pay_dup', 'https://x')", [m]);
    await valor(adm, "select public.admin_acao_loja($1, 'registrar_pagamento', $2::jsonb, 'pagou no balcão')", [loja, JSON.stringify({ mensalidade_id: m, forma: "dinheiro" })]);
    expect(
      await db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        return (await tx.query("select * from public._asaas_cobrancas_para_apagar($1)", [loja])).rows;
      }),
    ).toEqual([{ mensalidade_id: m, asaas_id: "pay_dup" }]);

    expect((await aplicar(pago("pay_dup", m))).resultado).toBe("duplicado");
    expect((await alertas(loja)).map((a) => a.tipo)).toEqual(["pagamento_duplicado"]);
    expect(await mensalidade(m)).toMatchObject({ forma_pagamento: "dinheiro", paga_pelo_asaas: false });

    await servidor("select public._asaas_soltar_cobranca($1, 'pay_dup')", [m]);
    expect((await mensalidade(m)).asaas_id).toBeNull();
  });

  it("pagamento de mensalidade cancelada (ex.: virou cortesia) gera alerta", async () => {
    const { loja, m } = await novaLoja();
    await servidor("select public._asaas_salvar_cobranca($1, 'pay_cort', 'https://x')", [m]);
    await valor(adm, "select public.admin_acao_loja($1, 'cancelar_mensalidade', $2::jsonb, 'combinado')", [loja, JSON.stringify({ mensalidade_id: m })]);
    expect((await aplicar(pago("pay_cort", m))).resultado).toBe("em_cancelada");
    expect((await alertas(loja)).map((a) => a.tipo)).toEqual(["pagamento_cancelada"]);
  });

  it("pagamento sem mensalidade no sistema: alerta sem loja; outras situações são ignoradas", async () => {
    expect((await aplicar(pago("pay_estranho", "nao-e-uuid"))).resultado).toBe("sem_mensalidade");
    expect((await aplicar({ pagamento_id: "pay_estranho2", situacao: "estornada" })).resultado).toBe("ignorado");
    expect((await alertas(null)).map((a) => a.tipo)).toEqual(["pagamento_sem_mensalidade"]);
  });

  it("cobrança apagada no Asaas solta o vínculo (o próximo Pagar cria outra)", async () => {
    const { m } = await novaLoja();
    await servidor("select public._asaas_salvar_cobranca($1, 'pay_apagada', 'https://x')", [m]);
    expect((await aplicar({ pagamento_id: "pay_apagada", referencia: m, situacao: "apagada" })).resultado).toBe("desvinculada");
    expect(await mensalidade(m)).toMatchObject({ status: "aberta", asaas_id: null, link_pagamento: null });
  });

  it("situação inválida é recusada", async () => {
    expect(await deveFalhar(aplicar({ pagamento_id: "pay_1", situacao: "talvez" }))).toMatch(/Pagamento do Asaas inválido/);
  });
});

describe("avisos (webhook) e painel do administrador", () => {
  it("o mesmo aviso só é processado uma vez; aviso com erro pode ser reprocessado", async () => {
    const reg = (id: string) => servidor<boolean>("select public._asaas_registrar_evento($1, 'PAYMENT_RECEIVED', 'pay_ev', '{\"id\":1}'::jsonb)", [id]);
    expect(await reg("evt_1")).toBe(true);
    await servidor("select public._asaas_concluir_evento('evt_1', 'baixada', null)");
    expect(await reg("evt_1")).toBe(false);

    expect(await reg("evt_2")).toBe(true);
    await servidor("select public._asaas_concluir_evento('evt_2', null, 'Asaas fora do ar')");
    expect(await reg("evt_2")).toBe(true);
    expect((await sql<{ tentativas: number }>("select tentativas from public.asaas_eventos where id = 'evt_2'"))[0].tentativas).toBe(2);
  });

  it("administrador vê alertas e avisos, e marca alerta como resolvido", async () => {
    expect(await deveFalhar(valor(zeca, "select public.admin_asaas()"))).toMatch(/Só o administrador/);
    const p = await valor<{ alertas: { id: number; tipo: string }[]; eventos: { id: string; erro: string | null }[]; config: Linha }>(adm, "select public.admin_asaas()");
    expect(p.alertas.length).toBeGreaterThan(0);
    expect(p.eventos.find((e) => e.id === "evt_2")?.erro).toBe("Asaas fora do ar");
    expect(await valor(adm, "select public.admin_asaas_evento('evt_2')")).toEqual({ id: 1 });

    const alvo = p.alertas[0].id;
    expect(await deveFalhar(valor(zeca, "select public.admin_resolver_alerta($1)", [alvo]))).toMatch(/Só o administrador/);
    await valor(adm, "select public.admin_resolver_alerta($1)", [alvo]);
    const depois = await valor<{ alertas: { id: number }[] }>(adm, "select public.admin_asaas()");
    expect(depois.alertas.map((a) => a.id)).not.toContain(alvo);
  });

  it("admin_loja mostra comprovante, valor pago e alertas da loja", async () => {
    const { loja, m } = await novaLoja();
    await aplicar(pago("pay_loja", m, { valor_centavos: 10190 }));
    await aplicar({ pagamento_id: "pay_loja", referencia: m, situacao: "estornada" });
    await aplicar(pago("pay_loja", m, { valor_centavos: 10190 }));
    const d = await valor<{ mensalidades: Linha[]; alertas: Linha[] }>(adm, "select public.admin_loja($1)", [loja]);
    expect(d.mensalidades.find((x) => x.id === m)).toMatchObject({ paga_pelo_asaas: true, valor_pago: 10190, comprovante_url: "https://sandbox.asaas.com/comprovantes/pay_loja" });
    expect(d.alertas).toHaveLength(1);
  });

  it("multa e juros configuráveis, com mensagem de qual campo está errado", async () => {
    const salvar = (p: Record<string, unknown>) => valor(adm, "select public.admin_salvar_config($1::jsonb)", [JSON.stringify(p)]);
    await salvar({ multa_percentual: 2, juros_mensal_percentual: 1 });
    expect(await valor(adm, "select public.admin_asaas() -> 'config'")).toEqual({ multa: 2, juros: 1 });
    expect(await deveFalhar(salvar({ multa_percentual: 11 }))).toMatch(/Multa: use um percentual de 0 a 10/);
    expect(await deveFalhar(salvar({ juros_mensal_percentual: "muito" }))).toMatch(/Juros: use um percentual de 0 a 10 ao mês/);
    // Os outros campos continuam como estavam.
    expect((await sql<{ carencia_dias: number }>("select carencia_dias from public.saas_config"))[0].carencia_dias).toBe(7);
    await salvar({ multa_percentual: 0, juros_mensal_percentual: 0 });
  });
});
