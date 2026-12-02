import { describe, expect, it } from "vitest";
import { deDiaAnterior, diasRestantes, formatDataHora, formatDiaHora, formatMes, formatPercent, nomeProprio, variacao } from "./format";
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

describe("diasRestantes", () => {
  const agora = Date.parse("2026-11-29T12:00:00Z");
  it("arredonda para cima e não fica negativo", () => {
    expect(diasRestantes("2026-12-13T12:00:00Z", agora)).toBe(14);
    expect(diasRestantes("2026-11-29T13:00:00Z", agora)).toBe(1);
    expect(diasRestantes("2026-11-28T12:00:00Z", agora)).toBe(0);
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

describe("nomeProprio", () => {
  it("tira o tudo-maiúsculo e o tudo-minúsculo", () => {
    expect(nomeProprio("GUSTAVO CARVALHO")).toBe("Gustavo Carvalho");
    expect(nomeProprio("maria da silva")).toBe("Maria da Silva");
    expect(nomeProprio("JOÃO DOS SANTOS E SOUZA")).toBe("João dos Santos e Souza");
  });
  it("hífen e apóstrofo", () => {
    expect(nomeProprio("ANA-LÚCIA D'ÁVILA")).toBe("Ana-Lúcia D'Ávila");
  });
  it("respeita quem já escreveu misturado; limpa espaços", () => {
    expect(nomeProprio("Ronald McDonald")).toBe("Ronald McDonald");
    expect(nomeProprio("  ZÉ   ")).toBe("Zé");
    expect(nomeProprio("DE SOUZA")).toBe("De Souza");
  });
});

describe("caixa de dia anterior", () => {
  it("compara pelo dia de São Paulo, não pelo UTC", () => {
    // 02/12 00:30 em SP = 02/12 03:30 UTC; 01/12 23:30 em SP = 02/12 02:30 UTC (mesmo dia em UTC!)
    const agora = "2026-12-02T03:30:00Z";
    expect(deDiaAnterior("2026-12-02T02:30:00Z", agora)).toBe(true);
    expect(deDiaAnterior("2026-12-02T03:00:00Z", agora)).toBe(false);
    expect(deDiaAnterior("2026-11-30T17:51:00Z", agora)).toBe(true);
  });
  it("formata dia e hora", () => {
    expect(formatDiaHora("2026-11-30T17:51:00Z")).toBe("30/11 às 14:51");
  });
});

describe("dias", () => {
  it("diaSP usa o fuso de São Paulo; somarDias atravessa mês e ano", async () => {
    const { diaSP, somarDias, formatDia } = await import("./format");
    expect(diaSP("2026-12-03T02:30:00Z")).toBe("2026-12-02"); // 23:30 em Brasília
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDias("2026-03-01", -1)).toBe("2026-02-28");
    expect(formatDia("2026-12-02")).toBe("02/12/2026");
  });
});
