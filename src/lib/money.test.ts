import { describe, expect, it } from "vitest";
import { formatBRL, margem, MINUS, parseBRL, somar, totalItem, troco } from "./money";

// Intl pt-BR separa "R$" do número com espaço não separável (U+00A0).
const nb = (s: string) => s.replace(/ /g, " ");

describe("formatBRL", () => {
  it("formata centavos em reais pt-BR", () => {
    expect(formatBRL(123456)).toBe(nb("R$ 1.234,56"));
    expect(formatBRL(5)).toBe(nb("R$ 0,05"));
    expect(formatBRL(0)).toBe(nb("R$ 0,00"));
  });

  it("usa o sinal tipográfico − nos negativos", () => {
    expect(formatBRL(-20000)).toBe(`${MINUS}${nb("R$ 200,00")}`);
  });

  it("modo always mostra + e −", () => {
    expect(formatBRL(5000, { sign: "always" })).toBe(`+${nb("R$ 50,00")}`);
    expect(formatBRL(-5000, { sign: "always" })).toBe(`${MINUS}${nb("R$ 50,00")}`);
    expect(formatBRL(0, { sign: "always" })).toBe(nb("R$ 0,00"));
  });

  it("semCentavos para títulos", () => {
    expect(formatBRL(9936712, { semCentavos: true })).toBe(nb("R$ 99.367"));
  });

  it("recusa valores que não são inteiros", () => {
    expect(() => formatBRL(10.5)).toThrow(TypeError);
  });
});

describe("parseBRL", () => {
  it.each([
    ["1.234,56", 123456],
    ["R$ 12,5", 1250],
    ["12", 1200],
    ["0,99", 99],
    [",5", 50],
    ["12.50", 1250],
    ["1.000", 100000],
    ["-3,10", -310],
    [`${MINUS}3,10`, -310],
    ["R$ 1.234,56", 123456],
  ])("%s → %i", (input, esperado) => {
    expect(parseBRL(input)).toBe(esperado);
  });

  it.each(["", "abc", "1,234", "1,2,3", "R$", "12.345.6"])("rejeita %j", (input) => {
    expect(parseBRL(input)).toBeNull();
  });
});

describe("totalItem", () => {
  it("multiplica preço por quantidade inteira", () => {
    expect(totalItem(450, 3000)).toBe(1350); // 3 × R$ 4,50
  });

  it("arredonda meio para cima no centavo (venda a quilo)", () => {
    expect(totalItem(3990, 1250)).toBe(4988); // 1,250 kg × 39,90 = 49,875
    expect(totalItem(1000, 333)).toBe(333);
    expect(totalItem(1, 500)).toBe(1); // 0,5 centavo → 1
    expect(totalItem(1, 499)).toBe(0);
  });

  it("combustível: 20,254 L × R$ 6,29", () => {
    expect(totalItem(629, 20254)).toBe(12740); // 127,39766 → 127,40
  });

  it("mantém o sinal em estornos", () => {
    expect(totalItem(3990, -1250)).toBe(-4988);
  });
});

describe("somar, margem e troco", () => {
  it("soma centavos", () => {
    expect(somar([100, 250, -50])).toBe(300);
    expect(somar([])).toBe(0);
  });

  it("margem sobre o preço de venda", () => {
    expect(margem(1000, 700)).toBeCloseTo(0.3);
    expect(margem(0, 100)).toBeNull();
  });

  it("troco positivo e falta negativa", () => {
    expect(troco(12740, 15000)).toBe(2260);
    expect(troco(12740, 10000)).toBe(-2740);
  });
});
