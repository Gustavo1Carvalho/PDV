import { describe, expect, it } from "vitest";
import { acumulado, decimalBR, mesDaUrl, mesesDisponiveis, planilhaCsv, somarMeses, type LinhaPlanilha } from "./mes";

describe("meses", () => {
  it("soma e subtrai meses atravessando o ano", () => {
    expect(somarMeses("2026-12", 1)).toBe("2027-01");
    expect(somarMeses("2026-01", -1)).toBe("2025-12");
    expect(somarMeses("2026-11", -12)).toBe("2025-11");
  });

  it("mês da URL: inválido ou futuro vira o mês atual", () => {
    expect(mesDaUrl("2026-11", "2026-12")).toBe("2026-11");
    expect(mesDaUrl("2027-01", "2026-12")).toBe("2026-12");
    expect(mesDaUrl("2026-13", "2026-12")).toBe("2026-12");
    expect(mesDaUrl("nov", "2026-12")).toBe("2026-12");
    expect(mesDaUrl(undefined, "2026-12")).toBe("2026-12");
    expect(mesDaUrl(["2026-11"], "2026-12")).toBe("2026-12");
  });

  it("lista do seletor: do atual até o mês da primeira venda", () => {
    expect(mesesDisponiveis("2026-09", "2026-12")).toEqual(["2026-12", "2026-11", "2026-10", "2026-09"]);
    expect(mesesDisponiveis(null, "2026-12")).toEqual(["2026-12"]);
    expect(mesesDisponiveis("2020-01", "2026-12")).toHaveLength(36);
  });
});

describe("acumulado", () => {
  it("este mês para no último dia com dados; o anterior vai até o fim", () => {
    const r = acumulado(
      [{ dia: 1, total: 100 }, { dia: 2, total: 50 }],
      [{ dia: 1, total: 80 }, { dia: 2, total: 0 }, { dia: 3, total: 40 }],
    );
    expect(r).toEqual([
      { dia: 1, atual: 100, anterior: 80 },
      { dia: 2, atual: 150, anterior: 80 },
      { dia: 3, atual: null, anterior: 120 },
    ]);
  });

  it("mês de 31 dias contra um de 30: o dia 31 não tem anterior", () => {
    const dias = (n: number) => Array.from({ length: n }, (_, i) => ({ dia: i + 1, total: 10 }));
    const r = acumulado(dias(31), dias(30));
    expect(r.at(-1)).toEqual({ dia: 31, atual: 310, anterior: null });
  });
});

describe("planilha", () => {
  const venda: LinhaPlanilha = {
    numero: 7,
    data: "02/11/2026",
    hora: "09:15",
    status: "concluida",
    operador: "Ana Ribeiro",
    funcionario: "",
    cliente: 'Bar "do Zé"; Centro',
    subtotal: 123456,
    desconto: 456,
    taxa_entrega: 0,
    total: 123000,
    pagamentos: [
      { forma: "pix", valor: 100000 },
      { forma: "dinheiro", valor: 23000 },
    ],
    motivo_cancelamento: "",
  };

  it("vírgula decimal sem separador de milhar", () => {
    expect(decimalBR(123456)).toBe("1234,56");
    expect(decimalBR(5)).toBe("0,05");
    expect(decimalBR(-5)).toBe("-0,05");
  });

  it("cabeçalho, BOM, ';' e aspas onde precisa", () => {
    const csv = planilhaCsv([venda, { ...venda, numero: 8, status: "cancelada", motivo_cancelamento: "Lançado em duplicidade" }]);
    expect(csv.startsWith("﻿Número;Data;Hora;Situação;")).toBe(true);
    const [, l1, l2] = csv.split("\r\n");
    expect(l1).toBe('7;02/11/2026;09:15;Concluída;Ana Ribeiro;;"Bar ""do Zé""; Centro";Pix 1000,00 + Dinheiro 230,00;1234,56;4,56;0,00;1230,00;');
    expect(l2).toMatch(/^8;.*;Cancelada;.*;Lançado em duplicidade$/);
  });

  it("texto que começa como fórmula vira texto", () => {
    const csv = planilhaCsv([{ ...venda, cliente: "=HYPERLINK(1)" }]);
    expect(csv).toContain(";'=HYPERLINK(1);");
    // valor negativo continua número
    expect(planilhaCsv([{ ...venda, desconto: -5 }])).toContain(";-0,05;");
  });
});
