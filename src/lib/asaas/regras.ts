import { createHash, timingSafeEqual } from "node:crypto";
import { ehBancoProtegido } from "@/lib/banco-protegido.mjs";

/**
 * Regras puras da integração com o Asaas (sem rede, sem banco): testadas em
 * regras.test.ts. A conversa com a API fica em api.ts; o que fazer com cada
 * pagamento, no banco (_asaas_aplicar).
 */

/** Pagamento como o Asaas devolve (só os campos que usamos). */
export type PagamentoAsaas = {
  id: string;
  customer: string;
  status: string;
  billingType: string;
  value: number;
  dueDate: string;
  deleted?: boolean;
  externalReference?: string | null;
  invoiceUrl?: string | null;
  bankSlipUrl?: string | null;
  transactionReceiptUrl?: string | null;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
  confirmedDate?: string | null;
};

export type SituacaoPagamento = { situacao: "paga" | "estornada" | "aberta" | "apagada"; motivo?: "estorno" | "contestacao" };

const PAGOS = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED"]);
const ESTORNOS = new Set(["REFUNDED", "REFUND_REQUESTED", "REFUND_IN_PROGRESS"]);
const CONTESTACOES = new Set(["CHARGEBACK_REQUESTED", "CHARGEBACK_DISPUTE", "AWAITING_CHARGEBACK_REVERSAL"]);
const ABERTOS = new Set(["PENDING", "OVERDUE", "AWAITING_RISK_ANALYSIS", "DUNNING_REQUESTED"]);

/**
 * O que a situação do pagamento no Asaas significa para a mensalidade.
 * Cartão "CONFIRMED" já conta como pago (o dinheiro cai depois, mas foi aprovado).
 * Situação desconhecida: null (não mexe em nada).
 */
export function situacaoDoPagamento(p: Pick<PagamentoAsaas, "status" | "deleted">): SituacaoPagamento | null {
  if (p.deleted) return { situacao: "apagada" };
  if (PAGOS.has(p.status)) return { situacao: "paga" };
  if (ESTORNOS.has(p.status)) return { situacao: "estornada", motivo: "estorno" };
  if (CONTESTACOES.has(p.status)) return { situacao: "estornada", motivo: "contestacao" };
  if (ABERTOS.has(p.status)) return { situacao: "aberta" };
  return null;
}

/** Cobrança ainda pode ser paga (Pix, boleto ou cartão)? */
export const cobrancaAberta = (p: Pick<PagamentoAsaas, "status" | "deleted">) => !p.deleted && (p.status === "PENDING" || p.status === "OVERDUE");

/** Forma de pagamento como o sistema guarda (mesmos nomes de FORMA_PAGAMENTO_NOME). */
export function formaDoPagamento(billingType: string): "pix" | "boleto" | "cartao" | "outro" {
  if (billingType === "PIX") return "pix";
  if (billingType === "BOLETO") return "boleto";
  if (billingType === "CREDIT_CARD" || billingType === "DEBIT_CARD") return "cartao";
  return "outro";
}

/** O Asaas trabalha em reais (99.9); o sistema, em centavos (9990). */
export const paraCentavos = (reais: number) => Math.round(reais * 100);
export const paraReais = (centavos: number) => Math.round(centavos) / 100;

/** Dia em que o cliente pagou (Pix/boleto: paymentDate; cartão: clientPaymentDate/confirmedDate). */
export const dataDoPagamento = (p: PagamentoAsaas) => p.clientPaymentDate ?? p.paymentDate ?? p.confirmedDate ?? null;

/** O Asaas não aceita criar cobrança com vencimento no passado: mensalidade já vencida vence hoje. */
export const vencimentoNoAsaas = (vencimento: string, hoje: string) => (vencimento < hoje ? hoje : vencimento);

export function descricaoCobranca(m: { loja: string; plano: string; ciclo: "mensal" | "anual"; vencimento: string }) {
  const [a, mes, d] = m.vencimento.split("-");
  return `Balcão PDV · ${m.loja} · ${m.ciclo === "anual" ? "anuidade" : "mensalidade"} com vencimento em ${d}/${mes}/${a} (plano ${m.plano})`.slice(0, 500);
}

/**
 * A chave do Asaas começa com "$". No .env.local ela vai como "\$aact_..."
 * (senão o Next.js trata o resto como variável). O Next.js tira a barra; o
 * Node (scripts e testes) não: aqui tiramos de qualquer jeito.
 */
export const normalizarChave = (chave: string) => chave.trim().replace(/^\\\$/, "$");

export type AmbienteAsaas = "sandbox" | "producao" | "teste";
export function ambienteAsaas(apiUrl: string): AmbienteAsaas {
  const host = (() => {
    try {
      return new URL(apiUrl).host;
    } catch {
      return "";
    }
  })();
  if (host === "api-sandbox.asaas.com" || host === "sandbox.asaas.com") return "sandbox";
  if (host === "api.asaas.com" || host === "www.asaas.com") return "producao";
  return "teste";
}

/**
 * Trava: com o banco de PRODUÇÃO só vale o Asaas de produção. Uma chave do
 * sandbox ali gravaria clientes e cobranças de teste nas lojas reais (é o que
 * aconteceria rodando o sistema no computador com o .env.local de testes).
 */
export function asaasPermitido(o: { supabaseUrl: string | undefined; apiUrl: string; apiKey: string }): boolean {
  if (!ehBancoProtegido(o.supabaseUrl)) return true;
  return ambienteAsaas(o.apiUrl) === "producao" && !o.apiKey.startsWith("$aact_hmlg_");
}

/** Limites da senha dos avisos (ASAAS_WEBHOOK_TOKEN): o Asaas aceita até 255. */
export const TOKEN_AVISO_MIN = 32;
export const TOKEN_AVISO_MAX = 255;

/**
 * O que está errado com a senha dos avisos, em português, ou null se está boa.
 * Espaços e quebras de linha nas pontas (comuns ao copiar e colar) são
 * ignorados; no meio, são erro.
 */
export function problemaTokenAviso(valor: string | undefined | null): string | null {
  const t = (valor ?? "").trim();
  if (!t) return "Falta o ASAAS_WEBHOOK_TOKEN nas variáveis do servidor.";
  if (/\s/.test(t)) return "O ASAAS_WEBHOOK_TOKEN tem espaços ou quebras de linha no meio. Use só letras e números, sem espaços.";
  if (t.length < TOKEN_AVISO_MIN) {
    return `O ASAAS_WEBHOOK_TOKEN está curto: tem ${t.length} caracteres, o mínimo é ${TOKEN_AVISO_MIN}. Use uma senha de 64 letras e números.`;
  }
  if (t.length > TOKEN_AVISO_MAX) {
    return `O ASAAS_WEBHOOK_TOKEN passa do limite do Asaas: tem ${t.length} caracteres, o máximo é ${TOKEN_AVISO_MAX}. Use uma senha de 64 letras e números.`;
  }
  return null;
}

/** Compara o token do aviso sem vazar nada pelo tempo de resposta. */
export function tokenIgual(recebido: string | null | undefined, esperado: string): boolean {
  if (!recebido || !esperado) return false;
  const a = createHash("sha256").update(recebido).digest();
  const b = createHash("sha256").update(esperado).digest();
  return timingSafeEqual(a, b);
}

/** Ids do Asaas (pay_..., cus_..., evt_...): só letras, números e "_" (vão na URL). */
export const idAsaasValido = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{3,80}$/.test(id);

/** Avisos (webhook) que interessam: tudo o que muda a situação de um pagamento. */
export const EVENTOS_WEBHOOK = [
  "PAYMENT_CONFIRMED",
  "PAYMENT_RECEIVED",
  "PAYMENT_DELETED",
  "PAYMENT_RESTORED",
  "PAYMENT_REFUNDED",
  "PAYMENT_REFUND_IN_PROGRESS",
  "PAYMENT_RECEIVED_IN_CASH_UNDONE",
  "PAYMENT_CHARGEBACK_REQUESTED",
  "PAYMENT_CHARGEBACK_DISPUTE",
  "PAYMENT_AWAITING_CHARGEBACK_REVERSAL",
] as const;
