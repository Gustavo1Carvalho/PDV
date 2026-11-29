import { describe, expect, it } from "vitest";
import { formatDataHora, formatMes, formatPercent, variacao } from "./format";
import { MINUS } from "./money";

describe("datas em America/Sao_Paulo", () => {
  it("converte UTC para o horário de Brasília", () => {
    // 02:30 UTC de 1º/12 ainda é 30/11 em São Paulo (UTC−3)
    expect(formatDataHora("2026-12-01T02:30:00Z")).toBe("30/11/2026, 23:30");
  });

  it("nome do mês", () => {
    expect(formatMes("2026-11")).toBe("novembro de 2026");
    expect(formatMes("2026-01", { comAno: false })).toBe("janeiro");
  });
});

describe("percentuais e variação", () => {
  it("formata com vírgula e sinal −", () => {
    expect(formatPercent(0.123)).toBe("12,3%");
    expect(formatPercent(-0.045)).toBe(`${MINUS}4,5%`);
  });

  it("variação entre períodos", () => {
    expect(variacao(110, 100)).toEqual({ pct: 0.1, direcao: "up" });
    expect(variacao(90, 100).direcao).toBe("down");
    expect(variacao(100, 100).direcao).toBe("flat");
    expect(variacao(50, 0)).toEqual({ pct: null, direcao: "up" });
  });
});
