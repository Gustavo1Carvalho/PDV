/**
 * Testes de isolamento entre lojas e de permissões por papel (RLS).
 * Rodam as migrações reais num Postgres em memória.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarLoja, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let ana: string; // dona da loja A (posto)
let bruno: string; // dono da loja B (comércio)
let olivia: string; // operadora da loja A
let gil: string; // gerente da loja A
let lojaA: string;
let lojaB: string;

beforeAll(async () => {
  db = await criarBanco();
  ana = await criarUsuario(db, "ana@exemplo.com", "Ana");
  bruno = await criarUsuario(db, "bruno@exemplo.com", "Bruno");
  olivia = await criarUsuario(db, "olivia@exemplo.com", "Olívia");
  gil = await criarUsuario(db, "gil@exemplo.com", "Gil");

  lojaA = await criarLoja(db, ana, "Posto Estrela", "posto", "12.345.678/0001-90", "(11) 98765-4321");
  lojaB = await criarLoja(db, bruno, "Mercadinho Bom Preço", "comercio");

  await comoAdmin(db, (tx) =>
    tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'operador'), ($1, $3, 'gerente')", [lojaA, olivia, gil]),
  );
}, 30_000);

const contar = (db: Db, user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => (await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) t`, params)).rows[0].n);

describe("criação da loja", () => {
  it("cria a loja com o dono e CNPJ/telefone só com dígitos (sem teste grátis)", async () => {
    const loja = await como(db, ana, async (tx) =>
      (await tx.query<{ cnpj: string; telefone: string; papel: string; demo: boolean }>(
        `select l.cnpj, l.telefone, public.meu_papel(l.id) as papel, l.demo from public.lojas l where l.id = $1`,
        [lojaA],
      )).rows[0],
    );
    expect(loja).toEqual({ cnpj: "12345678000190", telefone: "11987654321", papel: "dono", demo: false });
  });

  it("carrega o catálogo do posto com tanques e bicos", async () => {
    expect(await contar(db, ana, "select 1 from public.produtos where combustivel")).toBe(4);
    expect(await contar(db, ana, "select 1 from public.produtos where not combustivel")).toBe(8);
    expect(await contar(db, ana, "select 1 from public.tanques")).toBe(4);
    expect(await contar(db, ana, "select 1 from public.bicos")).toBe(4);
  });

  it("carrega o catálogo do comércio com itens por quilo", async () => {
    expect(await contar(db, bruno, "select 1 from public.produtos")).toBe(17);
    expect(await contar(db, bruno, "select 1 from public.produtos where unidade = 'KG'")).toBe(6);
  });

  it("carrega a distribuidora com preço de caixa", async () => {
    const carla = await criarUsuario(db, "carla@exemplo.com");
    await criarLoja(db, carla, "Distribuidora Gelada", "distribuidora");
    expect(await contar(db, carla, "select 1 from public.produtos where unidades_caixa is not null")).toBe(10);
  });

  it("ninguém cria loja sozinho: nem logado, nem sem login (só o administrador, pelo painel)", async () => {
    const dan = await criarUsuario(db, "dan@exemplo.com");
    expect(await deveFalhar(como(db, dan, (tx) => tx.query("select public._criar_loja($1, 'X loja', 'comercio')", [dan])))).toMatch(/permission denied/);
    expect(await deveFalhar(como(db, null, (tx) => tx.query("select public._criar_loja(null, 'X loja', 'comercio')")))).toMatch(/permission denied/);
    expect(await deveFalhar(como(db, dan, (tx) => tx.query("select public.admin_cadastrar_loja('{}'::jsonb)")))).toMatch(/Só o administrador/);
  });

  it("sem limite de lojas por dono", async () => {
    const eva = await criarUsuario(db, "eva@exemplo.com");
    for (let i = 1; i <= 4; i++) await criarLoja(db, eva, `Loja ${i}`, "comercio");
    expect(await contar(db, eva, "select 1 from public.lojas")).toBe(4);
  });
});

describe("isolamento entre lojas", () => {
  it("cada dono só enxerga a própria loja e os próprios produtos", async () => {
    expect(await contar(db, ana, "select 1 from public.lojas")).toBe(1);
    expect(await contar(db, bruno, "select 1 from public.lojas where id = $1", [lojaB])).toBe(1);
    expect(await contar(db, ana, "select 1 from public.lojas where id = $1", [lojaB])).toBe(0);
    expect(await contar(db, bruno, "select 1 from public.produtos where loja_id = $1", [lojaA])).toBe(0);
    expect(await contar(db, bruno, "select 1 from public.produto_custos where loja_id = $1", [lojaA])).toBe(0);
    expect(await contar(db, bruno, "select 1 from public.membros where loja_id = $1", [lojaA])).toBe(0);
  });

  it("não deixa inserir produto em loja alheia", async () => {
    await deveFalhar(
      como(db, bruno, (tx) =>
        tx.query("insert into public.produtos (loja_id, nome, preco_centavos) values ($1, 'Invasor', 100)", [lojaA]),
      ),
    );
  });

  it("não deixa alterar produto de loja alheia (update afeta 0 linhas)", async () => {
    const afetadas = await como(db, bruno, async (tx) =>
      (await tx.query("update public.produtos set preco_centavos = 1 where loja_id = $1", [lojaA])).affectedRows,
    );
    expect(afetadas).toBe(0);
  });

  it("não deixa apontar categoria de outra loja (FK composta)", async () => {
    const catB = await como(db, bruno, async (tx) =>
      (await tx.query<{ id: string }>("select id from public.categorias limit 1")).rows[0].id,
    );
    await deveFalhar(
      como(db, ana, (tx) =>
        tx.query("insert into public.produtos (loja_id, categoria_id, nome, preco_centavos) values ($1, $2, 'X', 100)", [lojaA, catB]),
      ),
    );
  });

  it("anônimo não vê nada", async () => {
    expect(await contar(db, null, "select 1 from public.lojas")).toBe(0);
    expect(await contar(db, null, "select 1 from public.produtos")).toBe(0);
  });
});

describe("papéis", () => {
  it("operador vê produtos mas não vê custo", async () => {
    expect(await contar(db, olivia, "select 1 from public.produtos")).toBe(12);
    expect(await contar(db, olivia, "select 1 from public.produto_custos")).toBe(0);
  });

  it("gerente vê custo", async () => {
    expect(await contar(db, gil, "select 1 from public.produto_custos")).toBe(12);
  });

  it("operador não altera preço", async () => {
    const afetadas = await como(db, olivia, async (tx) =>
      (await tx.query("update public.produtos set preco_centavos = 1")).affectedRows,
    );
    expect(afetadas).toBe(0);
  });

  it("gerente altera preço", async () => {
    const afetadas = await como(db, gil, async (tx) =>
      (await tx.query("update public.produtos set preco_centavos = preco_centavos where nome = 'Etanol'")).affectedRows,
    );
    expect(afetadas).toBe(1);
  });

  it("operador cadastra cliente no balcão (pela função), mas não exclui nem grava direto", async () => {
    await como(db, olivia, (tx) => tx.query("select public.salvar_cliente($1::jsonb)", [JSON.stringify({ loja_id: lojaA, nome: "Dona Maria" })]));
    expect(await deveFalhar(como(db, olivia, (tx) => tx.query("delete from public.clientes")))).toMatch(/permission denied/);
    expect(await deveFalhar(como(db, olivia, (tx) => tx.query("insert into public.clientes (loja_id, nome) values ($1, 'Direto')", [lojaA])))).toMatch(/permission denied/);
  });

  it("ninguém mexe na cobrança pela API, nem o dono", async () => {
    expect(await deveFalhar(como(db, ana, (tx) => tx.query("update public.lojas set demo = true where id = $1", [lojaA])))).toMatch(/permission denied/);
    for (const tabela of ["assinaturas", "mensalidades", "planos", "saas_config", "assinatura_historico"]) {
      expect(await deveFalhar(como(db, ana, (tx) => tx.query(`select * from public.${tabela}`)))).toMatch(/permission denied/);
    }
    expect(await deveFalhar(como(db, ana, (tx) => tx.query("update public.mensalidades set status = 'paga'")))).toMatch(/permission denied/);
    expect(await deveFalhar(como(db, ana, (tx) => tx.query("select public._gerar_mensalidades()")))).toMatch(/permission denied/);
  });

  it("dono edita o nome da loja; gerente não", async () => {
    const dono = await como(db, ana, async (tx) =>
      (await tx.query("update public.lojas set nome = 'Posto Estrela do Sul' where id = $1", [lojaA])).affectedRows,
    );
    const gerente = await como(db, gil, async (tx) =>
      (await tx.query("update public.lojas set nome = 'Hackeado' where id = $1", [lojaA])).affectedRows,
    );
    expect([dono, gerente]).toEqual([1, 0]);
  });

  it("venda sem estoque: padrão 'avisar'; só o dono troca para 'bloquear'", async () => {
    const politica = () =>
      como(db, ana, async (tx) =>
        (await tx.query<{ v: string }>("select venda_sem_estoque as v from public.lojas where id = $1", [lojaA])).rows[0].v,
      );
    expect(await politica()).toBe("avisar");
    const peloGerente = await como(db, gil, async (tx) =>
      (await tx.query("update public.lojas set venda_sem_estoque = 'bloquear' where id = $1", [lojaA])).affectedRows,
    );
    expect(peloGerente).toBe(0);
    await como(db, ana, (tx) => tx.query("update public.lojas set venda_sem_estoque = 'bloquear' where id = $1", [lojaA]));
    expect(await politica()).toBe("bloquear");
    await como(db, ana, (tx) => tx.query("update public.lojas set venda_sem_estoque = 'avisar' where id = $1", [lojaA]));
  });

  it("ninguém grava direto na equipe, nem o dono: só pelas funções", async () => {
    expect(await deveFalhar(como(db, ana, (tx) => tx.query("update public.membros set papel = 'gerente' where user_id = $1", [olivia])))).toMatch(/permission denied/);
    expect(await deveFalhar(como(db, ana, (tx) => tx.query("delete from public.membros where user_id = $1", [olivia])))).toMatch(/permission denied/);
    expect(await deveFalhar(como(db, ana, (tx) => tx.query("insert into public.membros (loja_id, user_id) values ($1, $2)", [lojaA, bruno])))).toMatch(/permission denied/);
  });

  it("dono não promove ninguém a dono nem muda a si mesmo", async () => {
    const alterar = (quem: string, alvo: string, papel: string, ativo: boolean | null = null) =>
      como(db, quem, (tx) => tx.query("select public.alterar_membro($1, $2, $3::public.papel, $4)", [lojaA, alvo, papel, ativo]));
    expect(await deveFalhar(alterar(ana, gil, "dono"))).toMatch(/Escolha o papel/);
    expect(await deveFalhar(alterar(ana, ana, "operador"))).toMatch(/seu próprio acesso/);
    expect(await deveFalhar(alterar(gil, olivia, "gerente"))).toMatch(/Só o dono/);
    expect(await deveFalhar(alterar(olivia, olivia, "gerente"))).toMatch(/Só o dono/);
  });

  it("membro desativado perde o acesso na hora; reativado volta", async () => {
    const ativo = (v: boolean) => como(db, ana, (tx) => tx.query("select public.alterar_membro($1, $2, 'operador', $3)", [lojaA, olivia, v]));
    await ativo(false);
    expect(await contar(db, olivia, "select 1 from public.produtos")).toBe(0);
    await ativo(true);
    expect(await contar(db, olivia, "select 1 from public.produtos")).toBeGreaterThan(0);
  });

  it("funções internas não ficam expostas", async () => {
    const msg = await deveFalhar(
      como(db, ana, (tx) => tx.query("select public.semear_catalogo($1, 'posto')", [lojaA])),
    );
    expect(msg).toMatch(/permission denied/);
  });

  it("colegas veem o nome uns dos outros; estranhos não", async () => {
    expect(await contar(db, olivia, "select 1 from public.perfis")).toBe(3); // Ana, Gil, Olívia
    expect(await contar(db, bruno, "select 1 from public.perfis")).toBe(1); // só ele
  });
});
