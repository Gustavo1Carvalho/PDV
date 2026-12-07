import { describe, expect, it } from "vitest";
import { comprovanteTexto, cupomTexto, type CupomDados } from "./cupom";

const cupom: CupomDados = {
  loja: { nome: "Posto Estrela", cnpj: "11222333000181", telefone: "11987654321" },
  numero: 1024,
  emitidoEm: "2026-11-30T21:42:00Z",
  operador: "Ana",
  funcionario: { rotulo: "Frentista", nome: "Zé" },
  cliente: null,
  enderecoEntrega: null,
  itens: [
    { nome: "Gasolina comum", quantidade: 7949, unidade: "L", preco: 629, total: 5000, detalhe: "Bico 3" },
    { nome: "Água mineral 500 ml", quantidade: 2000, unidade: "UN", preco: 350, total: 700, detalhe: null },
  ],
  subtotal: 5700,
  desconto: 0,
  taxaEntrega: 0,
  total: 5700,
  pagamentos: [{ forma: "dinheiro", valor: 5700, recebido: 10000, troco: 4300 }],
};

describe("cupomTexto", () => {
  const texto = cupomTexto(cupom);
  const linhas = texto.split("\n");

  it("cabe em 40 colunas", () => {
    expect(Math.max(...linhas.map((l) => l.length))).toBeLessThanOrEqual(40);
  });

  it("tem os dados essenciais, sem espaços especiais", () => {
    expect(texto).toContain("POSTO ESTRELA");
    expect(texto).toContain("CNPJ 11.222.333/0001-81");
    expect(texto).toContain("CUPOM NÃO FISCAL");
    expect(texto).toContain("Venda nº 1024");
    expect(texto).toContain("30/11/2026, 18:42"); // horário de Brasília
    expect(texto).toMatch(/7,949 L x R\$ 6,29\s+R\$ 50,00/);
    expect(texto).toMatch(/Troco\s+R\$ 43,00/);
    expect(texto).toContain("Frentista: Zé");
    expect(texto).not.toMatch(/ /);
  });

  it("alinha o valor à direita", () => {
    const total = linhas.find((l) => l.startsWith("TOTAL"))!;
    expect(total).toHaveLength(40);
    expect(total.endsWith("R$ 57,00")).toBe(true);
  });

  it("2ª via e venda cancelada aparecem no cupom", () => {
    const via = cupomTexto({ ...cupom, segundaVia: true });
    expect(via).toContain("2ª VIA");
    expect(via).not.toContain("CANCELADA");
    const canc = cupomTexto({ ...cupom, segundaVia: true, cancelamento: { em: "2026-11-30T22:10:00Z", por: "Gil", motivo: "Cliente desistiu" } });
    expect(canc).toContain("*** VENDA CANCELADA ***");
    expect(canc).toContain("Em 30/11/2026, 19:10");
    expect(canc).toContain("Por: Gil");
    expect(canc).toContain("Motivo: Cliente desistiu");
    expect(Math.max(...canc.split("\n").map((l) => l.length))).toBeLessThanOrEqual(40);
  });
});

describe("comprovante de pagamento do fiado", () => {
  const base = { numero: 12, cliente: "Maria Aparecida", forma: "dinheiro" as const, valor: 5000, recebido: 6000, troco: 1000, saldo: 6160, caixaNumero: 3, operador: "Olivia", loja: "Mercadinho", emitidoEm: "2026-12-02T15:00:00Z" };
  it("mostra pago, troco e o que ainda está em aberto", () => {
    const t = comprovanteTexto(base, 40);
    expect(t).toContain("COMPROVANTE DE PAGAMENTO");
    expect(t).toMatch(/Recebimento nº 12 +02\/12\/2026/);
    expect(t).toMatch(/Pago \(Dinheiro\) +R\$ 50,00/);
    expect(t).toMatch(/Troco +R\$ 10,00/);
    expect(t).toMatch(/Ainda em aberto +R\$ 61,60/);
    expect(t.split("\n").every((l) => l.length <= 40)).toBe(true);
  });
  it("conta quitada, sem troco", () => {
    const t = comprovanteTexto({ ...base, forma: "pix", recebido: 5000, troco: 0, saldo: 0 }, 32);
    expect(t).toContain("CONTA QUITADA");
    expect(t).not.toContain("Troco");
  });
});
