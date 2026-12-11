import { describe, expect, it } from "vitest";
import { notasSugeridas } from "./pagamentos";

describe("notasSugeridas", () => {
  it("as 3 primeiras notas acima do valor", () => {
    expect(notasSugeridas(4_730)).toEqual([5_000, 10_000, 20_000]);
    expect(notasSugeridas(1_250)).toEqual([2_000, 5_000, 10_000]);
    expect(notasSugeridas(300)).toEqual([500, 1_000, 2_000]);
  });
  it("valor igual a uma nota não sugere a própria nota (é o “Exato”)", () => {
    expect(notasSugeridas(5_000)).toEqual([10_000, 20_000]);
  });
  it("acima de R$ 200 só sobra o “Exato”", () => {
    expect(notasSugeridas(25_000)).toEqual([]);
  });
});
