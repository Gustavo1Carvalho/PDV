/**
 * Equipe (3D): convite por link (só o hash fica no banco), aceite com login,
 * papéis e desativação, lista da equipe com e-mail e caixa aberto.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { como, comoAdmin, criarBanco, criarUsuario, deveFalhar, type Db } from "./db";

let db: Db;
let ana: string; // dona
let gil: string; // gerente
let olivia: string; // operadora
let zeca: string; // vai ser convidado
let rita: string; // outra convidada
let mercado: string;

type Linha = Record<string, unknown>;
const valor = async <T = unknown>(user: string | null, sql: string, params: unknown[] = []) =>
  como(db, user, async (tx) => Object.values((await tx.query<Linha>(sql, params)).rows[0] ?? {})[0] as T);
const convidar = (user: string, papel = "operador", nome: string | null = null, telefone: string | null = null) =>
  valor<{ id: string; token: string; expira_em: string }>(user, "select public.criar_convite($1, $2::public.papel, $3, $4)", [mercado, papel, nome, telefone]);
const ver = (user: string | null, token: string) => valor<Linha | null>(user, "select public.ver_convite($1)", [token]);
const aceitar = (user: string | null, token: string) => valor<string>(user, "select public.aceitar_convite($1)", [token]);
const papel = async (user: string) =>
  (await db.query<{ papel: string; ativo: boolean }>("select papel, ativo from public.membros where loja_id = $1 and user_id = $2", [mercado, user])).rows[0] ?? null;

beforeAll(async () => {
  db = await criarBanco();
  [ana, gil, olivia, zeca, rita] = await Promise.all(["ana", "gil", "olivia", "zeca", "rita"].map((n) => criarUsuario(db, `${n}@exemplo.com`, n)));
  mercado = await valor<string>(ana, "select public.criar_loja('Mercadinho', 'comercio')");
  await comoAdmin(db, (tx) => tx.query("insert into public.membros (loja_id, user_id, papel) values ($1, $2, 'gerente'), ($1, $3, 'operador')", [mercado, gil, olivia]));
}, 60_000);

describe("convite por link", () => {
  it("só o dono convida; papel operador ou gerente; telefone conferido", async () => {
    expect(await deveFalhar(convidar(gil))).toMatch(/Só o dono convida/);
    expect(await deveFalhar(convidar(olivia))).toMatch(/Só o dono convida/);
    expect(await deveFalhar(convidar(ana, "dono"))).toMatch(/Escolha o papel/);
    expect(await deveFalhar(convidar(ana, "operador", "Zeca", "123"))).toMatch(/Telefone inválido/);
  });

  it("o banco guarda só o hash: o link não sai da tabela", async () => {
    const c = await convidar(ana, "gerente", "Zeca", "(11) 98888-7777");
    expect(c.token).toMatch(/^[0-9a-f]{64}$/);
    const linha = (await db.query<Linha>("select * from public.convites where id = $1", [c.id])).rows[0];
    expect(Object.values(linha).map(String)).not.toContain(c.token);
    expect(linha).toMatchObject({ papel: "gerente", nome: "Zeca", telefone: "11988887777", aceito_em: null });
    // o dono lê a lista; os outros não
    expect((await como(db, ana, (tx) => tx.query("select id from public.convites"))).rows.length).toBeGreaterThan(0);
    expect((await como(db, gil, (tx) => tx.query("select id from public.convites"))).rows.length).toBe(0);
  });

  it("o link mostra loja, papel e quem convidou, mesmo sem login; código errado não mostra nada", async () => {
    const c = await convidar(ana, "operador", "Rita");
    expect(await ver(null, c.token)).toMatchObject({ loja: "Mercadinho", papel: "operador", nome: "Rita", convidado_por: "ana", situacao: "valido" });
    expect(await ver(null, c.token.replace(/.$/, "x"))).toBeNull();
    expect(await ver(null, "")).toBeNull();
  });

  it("aceitar: precisa estar logado; vira membro com o papel do convite; o link vale uma vez só", async () => {
    const c = await convidar(ana, "gerente", "Zeca");
    expect(await deveFalhar(aceitar(null, c.token))).toMatch(/permission denied|Entre ou crie/);
    expect(await aceitar(zeca, c.token)).toBe(mercado);
    expect(await papel(zeca)).toEqual({ papel: "gerente", ativo: true });
    expect((await ver(null, c.token))?.situacao).toBe("aceito");
    expect(await deveFalhar(aceitar(rita, c.token))).toMatch(/já foi usado/);
    // já é da equipe: outro convite não duplica
    const outro = await convidar(ana);
    expect(await deveFalhar(aceitar(zeca, outro.token))).toMatch(/Você já faz parte da loja Mercadinho/);
  });

  it("cancelado e vencido não entram; aceito não se cancela", async () => {
    const c = await convidar(ana);
    await valor(ana, "select public.cancelar_convite($1)", [c.id]);
    expect((await ver(null, c.token))?.situacao).toBe("cancelado");
    expect(await deveFalhar(aceitar(rita, c.token))).toMatch(/foi cancelado/);
    expect(await deveFalhar(valor(gil, "select public.cancelar_convite($1)", [c.id]))).toMatch(/Convite não encontrado/);

    const v = await convidar(ana);
    await db.query("update public.convites set expira_em = now() - interval '1 minute' where id = $1", [v.id]);
    expect((await ver(null, v.token))?.situacao).toBe("expirado");
    expect(await deveFalhar(aceitar(rita, v.token))).toMatch(/venceu/);

    const usado = await convidar(ana);
    await aceitar(rita, usado.token);
    expect(await deveFalhar(valor(ana, "select public.cancelar_convite($1)", [usado.id]))).toMatch(/já foi aceito/);
  });
});

describe("equipe", () => {
  it("dono muda o papel e desativa; o desativado perde o acesso; um convite novo reativa", async () => {
    const alterar = (alvo: string, p: string, ativo: boolean | null) => valor(ana, "select public.alterar_membro($1, $2, $3::public.papel, $4)", [mercado, alvo, p, ativo]);
    await alterar(rita, "gerente", null);
    expect(await papel(rita)).toEqual({ papel: "gerente", ativo: true });
    await alterar(rita, "operador", false);
    expect(await papel(rita)).toEqual({ papel: "operador", ativo: false });
    expect(await valor(rita, "select public.meu_papel($1)", [mercado])).toBeNull();
    expect(await deveFalhar(valor(rita, "select public.abrir_caixa($1, 0)", [mercado]))).toMatch(/não tem acesso|Loja não encontrada|permission/i);
    expect(await deveFalhar(alterar(ana, "operador", false))).toMatch(/seu próprio acesso/);
    // A pessoa desativada não vê mais a loja, mas sabe de onde foi desativada (só o nome; só os seus).
    expect((await como(db, rita, (tx) => tx.query("select id from public.lojas"))).rows.length).toBe(0);
    expect(await valor(rita, "select public.meus_acessos_desativados()")).toEqual(["Mercadinho"]);
    expect(await valor(ana, "select public.meus_acessos_desativados()")).toEqual([]);
    expect(await deveFalhar(valor(null, "select public.meus_acessos_desativados()"))).toMatch(/permission denied/);

    const volta = await convidar(ana, "gerente");
    await aceitar(rita, volta.token);
    expect(await papel(rita)).toEqual({ papel: "gerente", ativo: true });
    expect(await valor(rita, "select public.meus_acessos_desativados()")).toEqual([]);
  });

  it("lista da equipe: gerente e dono veem nome, e-mail, papel e caixa aberto; operador não", async () => {
    await valor(olivia, "select public.abrir_caixa($1, 0)", [mercado]);
    const lista = await valor<Linha[]>(gil, "select public.listar_equipe($1)", [mercado]);
    const ol = lista.find((m) => m.email === "olivia@exemplo.com");
    expect(ol).toMatchObject({ nome: "olivia", papel: "operador", ativo: true, eu: false, caixa_aberto: expect.any(Number) });
    expect(lista[0]).toMatchObject({ email: "ana@exemplo.com", papel: "dono" }); // ativos, dono primeiro
    expect(lista.find((m) => m.email === "gil@exemplo.com")?.eu).toBe(true);
    expect(await deveFalhar(valor(olivia, "select public.listar_equipe($1)", [mercado]))).toMatch(/Só gerente ou dono/);
  });
});
