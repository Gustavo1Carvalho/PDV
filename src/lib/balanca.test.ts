import { describe, expect, it } from "vitest";
import { BALANCA_PADRAO, ean13Valido, itemDaEtiqueta, lerEtiqueta, montarEtiqueta } from "./balanca";

describe("etiqueta de balança", () => {
  it("monta e lê no padrão (2 · 4 dígitos · preço total)", () => {
    const e = montarEtiqueta("0001", 874, BALANCA_PADRAO);
    expect(e).toHaveLength(13);
    expect(e.startsWith("2000100")).toBe(true);
    expect(ean13Valido(e)).toBe(true);
    expect(lerEtiqueta(e, BALANCA_PADRAO)).toEqual({ codigoProduto: "0001", valor: 874 });
  });

  it("recusa dígito errado, outro prefixo ou tamanho errado", () => {
    const e = montarEtiqueta("0001", 874, BALANCA_PADRAO);
    const errado = e.slice(0, 12) + ((Number(e[12]) + 1) % 10);
    expect(lerEtiqueta(errado, BALANCA_PADRAO)).toBeNull();
    expect(lerEtiqueta("7891000315507", BALANCA_PADRAO)).toBeNull(); // EAN comum
    expect(lerEtiqueta("20001", BALANCA_PADRAO)).toBeNull();
  });

  it("código de 5 dígitos e valor de 6", () => {
    const cfg = { ...BALANCA_PADRAO, digitosCodigo: 5, digitosValor: 6 };
    const e = montarEtiqueta("12345", 123456, cfg);
    expect(lerEtiqueta(e, cfg)).toEqual({ codigoProduto: "12345", valor: 123456 });
  });

  it("preço: vale o impresso, quantidade arredondada como o banco", () => {
    expect(itemDaEtiqueta(874, "preco", 699)).toEqual({ quantidade: 1250, total: 874, totalFixo: 874 });
    // queijo a 49,90: R$ 12,47 → 0,250 kg (0,250 × 49,90 daria 12,48)
    expect(itemDaEtiqueta(1247, "preco", 4990)).toEqual({ quantidade: 250, total: 1247, totalFixo: 1247 });
  });

  it("peso: gramas viram a quantidade e o total é calculado", () => {
    expect(itemDaEtiqueta(1250, "peso", 699)).toEqual({ quantidade: 1250, total: 874 });
  });
});
