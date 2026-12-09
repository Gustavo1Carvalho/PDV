import { describe, expect, it } from "vitest";
import { asaasPermitido } from "@/lib/asaas/regras";
import { CONTAS_DEMO, criarTravaDemo, LOJAS_DEMO } from "../../scripts/demo-trava.mjs";
import { ehBancoDeTestes, ehBancoLocal, ehBancoProtegido, exigirBancoDeTeste, PROJETOS_PROTEGIDOS, refDoProjeto } from "./banco-protegido.mjs";

const PRODUCAO = `https://${PROJETOS_PROTEGIDOS[0]}.supabase.co`;

describe("trava do banco de produção", () => {
  it("reconhece o projeto de produção pelo endereço", () => {
    expect(refDoProjeto(PRODUCAO)).toBe(PROJETOS_PROTEGIDOS[0]);
    expect(ehBancoProtegido(PRODUCAO)).toBe(true);
    expect(ehBancoProtegido(`${PRODUCAO}/rest/v1/lojas`)).toBe(true);
    expect(ehBancoProtegido("https://outroprojeto.supabase.co")).toBe(false);
    expect(ehBancoProtegido("http://127.0.0.1:54321")).toBe(false);
    expect(ehBancoProtegido(undefined)).toBe(false);
  });

  it("banco local é só o deste computador", () => {
    expect(ehBancoLocal("http://127.0.0.1:54321")).toBe(true);
    expect(ehBancoLocal("http://localhost:54321")).toBe(true);
    expect(ehBancoLocal(PRODUCAO)).toBe(false);
    expect(ehBancoLocal("https://127.0.0.1.exemplo.com")).toBe(false);
    expect(ehBancoLocal("não é endereço")).toBe(false);
  });

  it("testes, seeds e demonstração: só o projeto de testes ou banco local; produção nunca", () => {
    const TESTES = "https://projetodetestes.supabase.co";
    expect(() => exigirBancoDeTeste(PRODUCAO, "Os testes", "projetodetestes")).toThrow(/banco de PRODUÇÃO/);
    // nem se alguém declarar a produção como "projeto de testes"
    expect(() => exigirBancoDeTeste(PRODUCAO, "Os testes", PROJETOS_PROTEGIDOS[0])).toThrow(/banco de PRODUÇÃO/);
    expect(ehBancoDeTestes(PRODUCAO, PROJETOS_PROTEGIDOS[0])).toBe(false);
    expect(() => exigirBancoDeTeste(TESTES, "Os testes", "projetodetestes")).not.toThrow();
    expect(() => exigirBancoDeTeste(TESTES, "Os testes", "")).toThrow(/não é o de testes/);
    expect(() => exigirBancoDeTeste("https://outroprojeto.supabase.co", "Os testes", "projetodetestes")).toThrow(/não é o de testes/);
    expect(() => exigirBancoDeTeste("http://127.0.0.1:54321", "Os testes", undefined)).not.toThrow();
    expect(() => exigirBancoDeTeste(undefined, "Os testes", undefined)).not.toThrow();
  });

  it("Vitest não alcança o Supabase nem o Asaas pela internet", async () => {
    await expect(fetch(`${PRODUCAO}/rest/v1/lojas`)).rejects.toThrow(/só usam o banco local/);
    await expect(fetch("https://api.asaas.com/v3/myAccount")).rejects.toThrow(/só usam o banco local/);
    await expect(fetch(new URL("https://api-sandbox.asaas.com/v3/payments"))).rejects.toThrow(/só usam o banco local/);
  });

  it("Asaas sandbox fica desligado com o banco de produção", () => {
    const sandbox = { apiUrl: "https://api-sandbox.asaas.com/v3", apiKey: "$aact_hmlg_x" };
    const producao = { apiUrl: "https://api.asaas.com/v3", apiKey: "$aact_prod_x" };
    expect(asaasPermitido({ supabaseUrl: PRODUCAO, ...sandbox })).toBe(false);
    expect(asaasPermitido({ supabaseUrl: PRODUCAO, ...producao })).toBe(true);
    // chave do sandbox apontada para o endereço de produção: também não
    expect(asaasPermitido({ supabaseUrl: PRODUCAO, apiUrl: producao.apiUrl, apiKey: sandbox.apiKey })).toBe(false);
    expect(asaasPermitido({ supabaseUrl: "http://127.0.0.1:54321", ...sandbox })).toBe(true);
  });

  describe("demonstração em produção (demo:hoje:producao)", () => {
    const lojas = () =>
      LOJAS_DEMO.map((nome, i) => ({ id: `loja-${i}`, nome, demo: true, membros: [...CONTAS_DEMO] }));

    it("só aceita exatamente as 3 lojas de demonstração", () => {
      expect(() => criarTravaDemo(lojas())).not.toThrow();
      expect(() => criarTravaDemo(lojas().slice(0, 2))).toThrow(/Esperava exatamente/);
      expect(() => criarTravaDemo([...lojas(), { id: "x", nome: "Mercadinho Real", demo: true, membros: [] }])).toThrow(/Esperava exatamente/);
      const trocada = lojas();
      trocada[0] = { ...trocada[0], nome: "Mercadinho Real" };
      expect(() => criarTravaDemo(trocada)).toThrow(/Esperava exatamente/);
      const naoDemo = lojas();
      naoDemo[1] = { ...naoDemo[1], demo: false };
      expect(() => criarTravaDemo(naoDemo)).toThrow(/não está marcada/);
      const comCliente = lojas();
      comCliente[2] = { ...comCliente[2], membros: [...CONTAS_DEMO, "conta de fora"] };
      expect(() => criarTravaDemo(comCliente)).toThrow(/membros que não são de demonstração/);
    });

    it("cada linha gravada precisa ser de uma loja de demonstração", () => {
      const t = criarTravaDemo(lojas());
      expect(() => t.conferirInsercao("vendas", [{ loja_id: "loja-0" }, { loja_id: "loja-2" }])).not.toThrow();
      expect(() => t.conferirInsercao("vendas", [{ loja_id: "loja-0" }, { loja_id: "loja-real" }])).toThrow(/fora das lojas de demonstração/);
      expect(() => t.conferirInsercao("venda_itens", [{ produto_id: "p" }])).toThrow(/fora das lojas de demonstração/);
    });

    it("só altera caixas lidos das lojas de demonstração", () => {
      const t = criarTravaDemo(lojas());
      expect(() => t.registrarCaixas("loja-real", [{ id: "c9" }])).toThrow(/fora da demonstração/);
      t.registrarCaixas("loja-1", [{ id: "c1" }]);
      expect(() => t.conferirAtualizacao("caixas", "c1")).not.toThrow();
      expect(() => t.conferirAtualizacao("caixas", "c9")).toThrow(/não permitida/);
      expect(() => t.conferirAtualizacao("vendas", "c1")).toThrow(/não permitida/);
    });
  });
});
