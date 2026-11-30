import { describe, expect, it } from "vitest";
import { criarDetector, type Foco } from "./leitor";

/** Simula teclas com os intervalos dados (um por tecla, incluindo o Enter). */
function digitar(texto: string, intervalos: number | number[], foco: Foco, comEnter = true, d = criarDetector()) {
  let t = 1000;
  const teclas = comEnter ? [...texto, "Enter"] : [...texto];
  return teclas.map((k, i) => d.tecla(k, (t += Array.isArray(intervalos) ? intervalos[i] : intervalos), foco));
}

describe("leitor de código de barras", () => {
  it("foco fora de campos: engole a rajada e entrega o código completo", () => {
    const acoes = digitar("7891000315507", 10, "outro");
    expect(acoes[0]).toEqual({ tipo: "passar", inicio: true });
    expect(acoes.slice(1, -1).every((a) => a.tipo === "engolir")).toBe(true);
    expect(acoes.at(-1)).toEqual({ tipo: "codigo", codigo: "7891000315507", restaurar: false });
  });

  it("foco em outro campo: não bloqueia nenhuma tecla; no Enter pede para restaurar o campo", () => {
    const acoes = digitar("7891000315507", 10, "campo");
    expect(acoes.slice(0, -1).every((a) => a.tipo === "passar")).toBe(true);
    expect(acoes.at(-1)).toEqual({ tipo: "codigo", codigo: "7891000315507", restaurar: true });
  });

  it("digitação muito rápida num campo, sem Enter, nunca perde caracteres", () => {
    // ex.: preço digitado rápido ("450"), ou preenchimento automático
    const acoes = digitar("450", 1, "campo", false);
    expect(acoes.every((a) => a.tipo === "passar")).toBe(true);
  });

  it("primeiras teclas atrasadas (computador ocupado) ainda dão o código completo", () => {
    const acoes = digitar("7891234567895", [500, 80, 90, 60, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5], "outro");
    expect(acoes.at(-1)).toEqual({ tipo: "codigo", codigo: "7891234567895", restaurar: false });
  });

  it("na busca: deixa tudo passar (o campo trata o Enter)", () => {
    expect(digitar("7891000315507", 10, "busca").every((a) => a.tipo === "passar")).toBe(true);
  });

  it("digitação humana não é confundida com leitor", () => {
    expect(digitar("1250", 120, "campo").every((a) => a.tipo === "passar")).toBe(true);
    expect(digitar("1250", 70, "outro").at(-1)).toEqual({ tipo: "passar" });
  });

  it("rajada curta demais não vira código", () => {
    expect(digitar("12", 10, "outro").at(-1)).toEqual({ tipo: "passar" });
  });

  it("Shift (letras maiúsculas) não interrompe; outras teclas sim", () => {
    const d = criarDetector();
    d.tecla("A", 1000, "outro");
    d.tecla("Shift", 1005, "outro");
    d.tecla("B", 1010, "outro");
    d.tecla("C", 1020, "outro");
    d.tecla("D", 1030, "outro");
    expect(d.tecla("Enter", 1040, "outro")).toEqual({ tipo: "codigo", codigo: "ABCD", restaurar: false });

    d.tecla("1", 2000, "outro");
    d.tecla("2", 2010, "outro");
    d.tecla("ArrowLeft", 2020, "outro");
    d.tecla("3", 2030, "outro");
    expect(d.tecla("Enter", 2040, "outro")).toEqual({ tipo: "passar" });
  });
});
