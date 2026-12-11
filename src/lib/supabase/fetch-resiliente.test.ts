import { describe, expect, it, vi } from "vitest";
import { fetchResiliente, podeRepetir } from "./fetch-resiliente";

const falha = (code?: string) => Object.assign(new TypeError("fetch failed"), { cause: code ? { code } : undefined });
const ok = () => new Response("{}", { status: 200 });

describe("fetchResiliente", () => {
  it("leitura: tenta de novo uma vez e dá certo", async () => {
    const base = vi.fn().mockRejectedValueOnce(falha("ECONNRESET")).mockResolvedValueOnce(ok());
    const r = await fetchResiliente({ base, esperaMs: 0 })("https://x/rest/v1/produtos", { method: "GET" });
    expect(r.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("escrita que falhou antes de sair (sem conexão): pode repetir", async () => {
    const base = vi.fn().mockRejectedValueOnce(falha("ECONNREFUSED")).mockResolvedValueOnce(ok());
    await fetchResiliente({ base, esperaMs: 0 })("https://x/rest/v1/rpc/finalizar_venda", { method: "POST" });
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("escrita que caiu no meio (conexão cortada): NÃO repete, para não gravar duas vezes", async () => {
    const base = vi.fn().mockRejectedValue(falha("ECONNRESET"));
    await expect(fetchResiliente({ base, esperaMs: 0 })("https://x/rest/v1/rpc/finalizar_venda", { method: "POST" })).rejects.toThrow("fetch failed");
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("desiste depois da segunda tentativa", async () => {
    const base = vi.fn().mockRejectedValue(falha("ENOTFOUND"));
    await expect(fetchResiliente({ base, esperaMs: 0 })("https://x/auth/v1/user")).rejects.toThrow();
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("erro que não é de rede não repete", () => {
    expect(podeRepetir(new Error("outro"), "GET")).toBe(false);
    expect(podeRepetir(falha(), "POST")).toBe(false);
  });
});
