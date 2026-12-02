import { describe, expect, it } from "vitest";
import { lerCsv } from "@/lib/csv";
import { lerDinheiro, lerNumero, lerPlanilha, modeloPlanilha } from "./importacao";

describe("CSV", () => {
  it("ponto e vírgula do Excel, aspas, BOM e \\r\\n", () => {
    expect(lerCsv('﻿nome;preco\r\n"Pão; francês";"1,50"\r\n"Diz ""oi""";2\r\n\r\n')).toEqual([
      ["nome", "preco"],
      ["Pão; francês", "1,50"],
      ['Diz "oi"', "2"],
    ]);
  });
  it("também aceita vírgula como separador", () => {
    expect(lerCsv("nome,preco\nArroz,27.90")).toEqual([["nome", "preco"], ["Arroz", "27.90"]]);
  });
});

describe("valores da planilha", () => {
  it("dinheiro em vários formatos", () => {
    expect(lerDinheiro("R$ 1.234,56")).toBe(123456);
    expect(lerDinheiro("12,9")).toBe(1290);
    expect(lerDinheiro("12.90")).toBe(1290);
    expect(lerDinheiro("12")).toBe(1200);
    expect(lerDinheiro("")).toBeNull();
    expect(lerDinheiro("doze")).toBeNaN();
  });
  it("números com até 3 casas", () => {
    expect(lerNumero("1,5")).toBe(1.5);
    expect(lerNumero("8.250")).toBe(8.25);
    expect(lerNumero("1,2345")).toBeNaN();
  });
});

describe("lerPlanilha", () => {
  it("o modelo baixado é lido sem erros", () => {
    for (const seg of ["comercio", "posto", "distribuidora"] as const) {
      const p = lerPlanilha(modeloPlanilha(seg), 4);
      expect(p.erroGeral).toBeNull();
      expect(p.linhas).toHaveLength(2);
      expect(p.linhas.flatMap((l) => l.erros)).toEqual([]);
    }
    const [biscoito, linguica] = lerPlanilha(modeloPlanilha("comercio"), 4).linhas;
    expect(biscoito).toMatchObject({ linha: 2, nome: "Biscoito recheado 140 g", unidade: "UN", preco_centavos: 450, custo_centavos: 280, estoque: 48 });
    expect(linguica).toMatchObject({ unidade: "KG", estoque: 8.5, codigo_balanca: "0010" });
  });

  it("títulos com acento e espaço; colunas desconhecidas são ignoradas", () => {
    const p = lerPlanilha("Produto;Preço de venda;Código de barras;Observação\nArroz;27,90;789;x", 4);
    expect(p.colunasIgnoradas).toEqual(["Observação"]);
    expect(p.linhas[0]).toMatchObject({ nome: "Arroz", preco_centavos: 2790, codigo_barras: "789", erros: [] });
  });

  it("aponta os erros de cada linha", () => {
    const p = lerPlanilha(
      [
        "nome;preco;unidade;estoque;unidades_caixa;preco_caixa;codigo_barras;codigo_balanca",
        ";;caixa;1,5;12;;111;",
        "Queijo;49,90;KG;;;;111;12",
      ].join("\n"),
      4,
    );
    expect(p.linhas[0].erros).toEqual([
      "Falta o nome.",
      "Unidade “caixa” inválida: use UN ou KG.",
      "Falta o preço.",
      "Estoque com vírgula só para produto em KG.",
      "Para caixa, preencha unidades_caixa e preco_caixa (ou nenhum dos dois).",
    ]);
    expect(p.linhas[1].erros).toEqual(["Código de barras repetido (também na linha 2).", "O código de balança deve ter 4 dígitos."]);
  });

  it("código EAN/UPC com dígito verificador errado: avisa, mas não impede; código interno passa sem aviso", () => {
    const p = lerPlanilha(["nome;preco;codigo_barras", "Arroz;27,90;7891000315508", "Feijão;8,99;7891000315507", "Pão;1,00;PAO-01"].join("\n"), 4);
    expect(p.linhas.map((l) => [l.erros, l.avisos])).toEqual([
      [[], ["Esse código parece estar errado, confira."]],
      [[], []],
      [[], []],
    ]);
  });

  it("sem as colunas obrigatórias, explica", () => {
    expect(lerPlanilha("descricao_curta;valor_x\na;b", 4).erroGeral).toMatch(/“nome” e “preco”/);
  });
});
