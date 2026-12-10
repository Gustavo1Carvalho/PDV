import { describe, expect, it } from "vitest";
import {
  problemaTokenAviso,
  ambienteAsaas,
  cobrancaAberta,
  dataDoPagamento,
  descricaoCobranca,
  formaDoPagamento,
  idAsaasValido,
  normalizarChave,
  paraCentavos,
  paraReais,
  situacaoDoPagamento,
  tokenIgual,
  vencimentoNoAsaas,
  type PagamentoAsaas,
} from "./regras";

describe("situação do pagamento no Asaas", () => {
  it("pago: Pix/boleto recebido, cartão confirmado, recebido em dinheiro", () => {
    for (const status of ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED"]) expect(situacaoDoPagamento({ status })).toEqual({ situacao: "paga" });
  });
  it("estorno e contestação do cartão", () => {
    for (const status of ["REFUNDED", "REFUND_REQUESTED", "REFUND_IN_PROGRESS"]) expect(situacaoDoPagamento({ status })).toEqual({ situacao: "estornada", motivo: "estorno" });
    for (const status of ["CHARGEBACK_REQUESTED", "CHARGEBACK_DISPUTE", "AWAITING_CHARGEBACK_REVERSAL"])
      expect(situacaoDoPagamento({ status })).toEqual({ situacao: "estornada", motivo: "contestacao" });
  });
  it("em aberto, apagada e desconhecida", () => {
    expect(situacaoDoPagamento({ status: "PENDING" })).toEqual({ situacao: "aberta" });
    expect(situacaoDoPagamento({ status: "OVERDUE" })).toEqual({ situacao: "aberta" });
    expect(situacaoDoPagamento({ status: "PENDING", deleted: true })).toEqual({ situacao: "apagada" });
    expect(situacaoDoPagamento({ status: "ALGO_NOVO" })).toBeNull();
  });
  it("só cobrança pendente ou vencida (e não apagada) ainda pode ser paga", () => {
    expect(cobrancaAberta({ status: "PENDING" })).toBe(true);
    expect(cobrancaAberta({ status: "OVERDUE" })).toBe(true);
    expect(cobrancaAberta({ status: "PENDING", deleted: true })).toBe(false);
    expect(cobrancaAberta({ status: "REFUNDED" })).toBe(false);
  });
});

describe("conversões", () => {
  it("forma de pagamento", () => {
    expect(formaDoPagamento("PIX")).toBe("pix");
    expect(formaDoPagamento("BOLETO")).toBe("boleto");
    expect(formaDoPagamento("CREDIT_CARD")).toBe("cartao");
    expect(formaDoPagamento("UNDEFINED")).toBe("outro");
  });
  it("reais ↔ centavos sem erro de arredondamento", () => {
    expect(paraCentavos(99.9)).toBe(9990);
    expect(paraCentavos(0.29)).toBe(29);
    expect(paraCentavos(149.9)).toBe(14990);
    expect(paraReais(9990)).toBe(99.9);
  });
  it("data do pagamento: a do cliente, senão a de recebimento, senão a de confirmação", () => {
    const p = { id: "pay_1", customer: "cus_1", status: "RECEIVED", billingType: "PIX", value: 1, dueDate: "2026-12-10" } satisfies PagamentoAsaas;
    expect(dataDoPagamento({ ...p, paymentDate: "2026-12-09", clientPaymentDate: "2026-12-08" })).toBe("2026-12-08");
    expect(dataDoPagamento({ ...p, paymentDate: "2026-12-09" })).toBe("2026-12-09");
    expect(dataDoPagamento({ ...p, confirmedDate: "2026-12-07" })).toBe("2026-12-07");
    expect(dataDoPagamento(p)).toBeNull();
  });
  it("mensalidade vencida vence hoje no Asaas (ele não aceita data no passado)", () => {
    expect(vencimentoNoAsaas("2026-12-01", "2026-12-08")).toBe("2026-12-08");
    expect(vencimentoNoAsaas("2026-12-10", "2026-12-08")).toBe("2026-12-10");
  });
  it("descrição da cobrança", () => {
    expect(descricaoCobranca({ loja: "Mercadinho Bom Dia", plano: "Essencial", ciclo: "mensal", vencimento: "2027-01-07" })).toBe(
      "Balcão PDV · Mercadinho Bom Dia · mensalidade com vencimento em 07/01/2027 (plano Essencial)",
    );
    expect(descricaoCobranca({ loja: "Posto", plano: "Posto", ciclo: "anual", vencimento: "2027-01-07" })).toContain("anuidade");
  });
});

describe("configuração e segurança", () => {
  it("chave com barra antes do $ (como no .env.local) fica certa", () => {
    expect(normalizarChave("\\$aact_hmlg_abc")).toBe("$aact_hmlg_abc");
    expect(normalizarChave("$aact_hmlg_abc")).toBe("$aact_hmlg_abc");
    expect(normalizarChave(" $aact_prod_abc \n")).toBe("$aact_prod_abc");
  });
  it("ambiente pelo endereço da API", () => {
    expect(ambienteAsaas("https://api-sandbox.asaas.com/v3")).toBe("sandbox");
    expect(ambienteAsaas("https://api.asaas.com/v3")).toBe("producao");
    expect(ambienteAsaas("http://localhost:4010/v3")).toBe("teste");
    expect(ambienteAsaas("não é url")).toBe("teste");
  });
  it("token do aviso: igual só se for exatamente o mesmo", () => {
    expect(tokenIgual("abc123", "abc123")).toBe(true);
    expect(tokenIgual("abc124", "abc123")).toBe(false);
    expect(tokenIgual("abc", "abc123")).toBe(false);
    expect(tokenIgual(null, "abc123")).toBe(false);
    expect(tokenIgual("", "")).toBe(false);
  });
  it("ids do Asaas que vão na URL", () => {
    expect(idAsaasValido("pay_0_wvwx9x4gadrjrs")).toBe(true);
    expect(idAsaasValido("cus_000010304492")).toBe(true);
    expect(idAsaasValido("../customers")).toBe(false);
    expect(idAsaasValido("pay_1?x=1")).toBe(false);
    expect(idAsaasValido(42)).toBe(false);
  });
});

describe("senha dos avisos (ASAAS_WEBHOOK_TOKEN)", () => {
  const boa = "ExemploFalsoDeSenha2Avisos9Teste".repeat(2); // 64 letras e números (valor falso)

  it("aceita 64 letras e números, mesmo com espaço ou quebra de linha nas pontas", () => {
    expect(problemaTokenAviso(boa)).toBeNull();
    expect(problemaTokenAviso(`  ${boa}\n`)).toBeNull();
    expect(problemaTokenAviso("a".repeat(32))).toBeNull();
    expect(problemaTokenAviso("a".repeat(255))).toBeNull();
  });

  it("explica o que está errado: vazio, espaços no meio, curto ou acima de 255", () => {
    expect(problemaTokenAviso(undefined)).toMatch(/Falta o ASAAS_WEBHOOK_TOKEN/);
    expect(problemaTokenAviso("   ")).toMatch(/Falta o ASAAS_WEBHOOK_TOKEN/);
    expect(problemaTokenAviso(`${boa.slice(0, 30)} ${boa.slice(30)}`)).toMatch(/espaços/);
    expect(problemaTokenAviso(`${boa}\n${boa}`)).toMatch(/quebras de linha/);
    expect(problemaTokenAviso("abc123")).toMatch(/curto: tem 6 caracteres, o mínimo é 32/);
    expect(problemaTokenAviso("a".repeat(256))).toMatch(/passa do limite do Asaas: tem 256 caracteres, o máximo é 255/);
  });
});
