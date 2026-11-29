import { describe, expect, it } from "vitest";
import { caixasParaUnidades, formatQuantidade, litrosPorValor, parseQuantidade } from "./quantity";

describe("parseQuantidade", () => {
  it.each([
    ["1,250", 1250],
    ["1.250", 1250],
    ["3", 3000],
    ["0,5", 500],
    ["0,005", 5],
  ])("%s → %i milésimos", (input, esperado) => {
    expect(parseQuantidade(input)).toBe(esperado);
  });

  it.each(["", "1,2345", "-1", "abc", "1,"])("rejeita %j", (input) => {
    expect(parseQuantidade(input)).toBeNull();
  });
});

describe("formatQuantidade", () => {
  it("quilo e litro com 3 casas", () => {
    expect(formatQuantidade(1250, "KG")).toBe("1,250 kg");
    expect(formatQuantidade(20254, "L")).toBe("20,254 L");
  });

  it("unidade e caixa sem casas", () => {
    expect(formatQuantidade(3000, "UN")).toBe("3 un");
    expect(formatQuantidade(2000, "CX", { sufixo: false })).toBe("2");
  });
});

describe("litrosPorValor (posto)", () => {
  it("R$ 50,00 de gasolina a R$ 6,29 → 7,949 L (trunca)", () => {
    expect(litrosPorValor(5000, 629)).toBe(7949);
  });

  it("recusa preço zero", () => {
    expect(() => litrosPorValor(5000, 0)).toThrow(RangeError);
  });
});

describe("caixasParaUnidades (distribuidora)", () => {
  it("2 caixas de 12 = 24 unidades", () => {
    expect(caixasParaUnidades(2000, 12)).toBe(24000);
  });

  it("recusa unidades por caixa inválidas", () => {
    expect(() => caixasParaUnidades(1000, 0)).toThrow(RangeError);
  });
});
