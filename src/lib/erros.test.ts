import { describe, expect, it } from "vitest";
import { falhaPassageira, mensagemDoBanco } from "./erros";

describe("falhaPassageira", () => {
  it("sem resposta do banco (fetch failed) ou erro 5xx: pode tentar de novo", () => {
    expect(falhaPassageira({ code: "" }, 0)).toBe(true);
    expect(falhaPassageira({ code: "PGRST002" }, 503)).toBe(true);
    expect(falhaPassageira({ code: "57014" }, 500)).toBe(true); // tempo esgotado
    expect(falhaPassageira({ code: "40001" }, 409)).toBe(true);
    expect(falhaPassageira({ code: "08006" })).toBe(true);
  });
  it("erro de regra de negócio não é passageiro", () => {
    expect(falhaPassageira({ code: "P0001" }, 400)).toBe(false);
    expect(falhaPassageira({ code: "42501" }, 403)).toBe(false);
    expect(falhaPassageira({ code: "23505" }, 409)).toBe(false);
    expect(falhaPassageira(null, 200)).toBe(false);
  });
  it("a mensagem de negócio continua em português", () => {
    expect(mensagemDoBanco({ code: "P0001", message: "Caixa fechado." })).toBe("Caixa fechado.");
  });
});
