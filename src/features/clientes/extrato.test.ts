import { describe, expect, it } from "vitest";
import { comSaldo, type LinhaExtratoBanco } from "./extrato";

const linha = (tipo: "venda" | "recebimento", valor: number, anulado = false): LinhaExtratoBanco => ({
  tipo,
  id: `${tipo}-${valor}`,
  numero: 1,
  data: "2026-12-02T12:00:00Z",
  valor,
  total: valor,
  forma: tipo === "venda" ? null : "pix",
  anulado,
  anulado_em: null,
  anulado_por: anulado ? "GIL SOUZA" : null,
  motivo: null,
  por: "olivia",
  caixa_numero: 3,
});

describe("extrato do cliente", () => {
  it("saldo depois de cada lançamento, do mais novo ao mais antigo; anulado não mexe", () => {
    // mais novo primeiro: pagou 30, pagamento estornado de 10, comprou 50, comprou 20
    const r = comSaldo(40, [linha("recebimento", 3000), linha("recebimento", 1000, true), linha("venda", 5000), linha("venda", 2000)].map((l) => ({ ...l, valor: l.valor / 100 })));
    expect(r.map((l) => l.saldoDepois)).toEqual([40, 70, 70, 20]);
    expect(r[1].anuladoPor).toBe("Gil Souza");
    expect(r[0].por).toBe("Olivia");
  });
});
