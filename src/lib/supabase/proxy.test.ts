import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { atualizarSessao, semConfiguracao } from "./proxy";

/**
 * Trava do proxy: sem as variáveis do Supabase no servidor (o que aconteceu no
 * Netlify em 2026-12-09), o site publicado não pode deixar abrir as telas sem
 * conferir o login.
 */
const pedido = (caminho: string) => new NextRequest(`https://balcao-pdv.netlify.app${caminho}`);

describe("proxy sem configuração do Supabase", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("no site publicado bloqueia com a página de manutenção (503), em qualquer tela", async () => {
    for (const caminho of ["/painel", "/admin", "/entrar", "/vender"]) {
      const r = semConfiguracao(pedido(caminho), "production");
      expect(r.status).toBe(503);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.text()).toContain("Balcão PDV em manutenção");
    }
  });

  it("no computador de quem programa deixa passar (a tela explica o que falta)", () => {
    const r = semConfiguracao(pedido("/painel"), "development");
    expect(r.status).toBe(200);
    expect(r.headers.get("x-middleware-next")).toBe("1");
  });

  it("atualizarSessao usa a trava quando as variáveis faltam", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await atualizarSessao(pedido("/painel"));
    expect(r.status).toBe(503);
    expect(erro).toHaveBeenCalledWith(expect.stringContaining("Variáveis do Supabase ausentes"));
    erro.mockRestore();
  });
});
