import { describe, expect, it } from "vitest";
import { codigoSuspeito, digitoVerificador } from "./codigo-barras";

describe("dígito verificador", () => {
  it("EAN-13", () => {
    expect(digitoVerificador("789100031550")).toBe(7); // 7891000315507
    expect(codigoSuspeito("7891000315507")).toBe(false);
    expect(codigoSuspeito("7891000315508")).toBe(true);
    // um dígito trocado no meio
    expect(codigoSuspeito("7891000351507")).toBe(true);
  });

  it("EAN-8", () => {
    expect(codigoSuspeito("96385074")).toBe(false);
    expect(codigoSuspeito("96385075")).toBe(true);
  });

  it("UPC-A (12)", () => {
    expect(codigoSuspeito("036000291452")).toBe(false);
    expect(codigoSuspeito("036000291453")).toBe(true);
  });

  it("códigos internos de outros tamanhos ou com letras nunca são suspeitos", () => {
    for (const c of ["123", "0001", "1234567", "12345678901", "12345678901234", "ABC-12", "PAO.FRANCES"]) {
      expect(codigoSuspeito(c)).toBe(false);
    }
  });

  it("ignora espaços em volta", () => {
    expect(codigoSuspeito(" 7891000315507 ")).toBe(false);
  });
});
