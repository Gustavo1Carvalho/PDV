import { describe, expect, it } from "vitest";
import { fundoForaDoNormal } from "./fundo";

describe("fundoForaDoNormal", () => {
  it("valores comuns passam direto", () => {
    expect(fundoForaDoNormal(10_000, 10_000)).toBe(false);
    expect(fundoForaDoNormal(0, null)).toBe(false);
    expect(fundoForaDoNormal(200_000, null)).toBe(false);
  });
  it("digitar por cima do sugerido (R$ 100.001,00) pede confirmação", () => {
    expect(fundoForaDoNormal(10_000_100, 10_000)).toBe(true);
  });
  it("sem sugestão, acima de R$ 2.000 pede confirmação", () => {
    expect(fundoForaDoNormal(250_000, null)).toBe(true);
  });
  it("loja que costuma deixar muito na gaveta não é incomodada", () => {
    expect(fundoForaDoNormal(300_000, 250_000)).toBe(false);
  });
});
