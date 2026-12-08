import { idAsaasValido, type PagamentoAsaas } from "./regras";

/**
 * Conversa com a API do Asaas (v3). Recebe a chave e o endereço por
 * parâmetro: quem lê o .env é servidor.ts (só no servidor). Assim dá para
 * testar com um fetch de mentira (api.test.ts).
 */

export class AsaasErro extends Error {
  constructor(
    /** status HTTP; 0 = sem resposta (rede, tempo esgotado) */
    readonly status: number,
    readonly codigo: string | null,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "AsaasErro";
  }
}

type Lista<T> = { data: T[]; totalCount?: number; hasMore?: boolean };
export type ClienteAsaas = { id: string; name: string; externalReference?: string | null; deleted?: boolean };
export type WebhookAsaas = { id: string; name?: string; url: string; email?: string; enabled: boolean; interrupted: boolean; events: string[] };
type Aviso = { id: string; enabled: boolean };

export type NovoCliente = {
  name: string;
  cpfCnpj: string;
  email: string;
  mobilePhone: string;
  company?: string;
  externalReference: string;
  notificationDisabled: boolean;
};

export type NovaCobranca = {
  customer: string;
  billingType: "UNDEFINED";
  value: number;
  dueDate: string;
  description: string;
  externalReference: string;
  fine?: { value: number; type: "PERCENTAGE" };
  interest?: { value: number };
};

export type OpcoesAsaas = { apiUrl: string; apiKey: string; fetch?: typeof fetch; tempoLimiteMs?: number };

function id(valor: string): string {
  if (!idAsaasValido(valor)) throw new AsaasErro(0, "id_invalido", "Identificador do Asaas inválido.");
  return valor;
}

export function criarAsaas({ apiUrl, apiKey, fetch: buscar = fetch, tempoLimiteMs = 15_000 }: OpcoesAsaas) {
  const base = apiUrl.replace(/\/+$/, "");

  async function req<T>(metodo: "GET" | "POST" | "PUT" | "DELETE", caminho: string, corpo?: unknown): Promise<T> {
    let r: Response;
    try {
      r = await buscar(base + caminho, {
        method: metodo,
        headers: { access_token: apiKey, "User-Agent": "BalcaoPDV", "Content-Type": "application/json", Accept: "application/json" },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(tempoLimiteMs),
        cache: "no-store",
      });
    } catch {
      throw new AsaasErro(0, "sem_resposta", "O Asaas não respondeu a tempo. Tente de novo em instantes.");
    }
    const texto = await r.text();
    let json: unknown = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      json = null;
    }
    if (!r.ok) {
      const e = (json as { errors?: { code?: string; description?: string }[] } | null)?.errors?.[0];
      if (r.status === 401) throw new AsaasErro(401, e?.code ?? "nao_autorizado", "O Asaas recusou a chave da API (ASAAS_API_KEY). Confira a chave no .env.local.");
      throw new AsaasErro(r.status, e?.code ?? null, e?.description ?? `O Asaas respondeu com erro ${r.status}.`);
    }
    return json as T;
  }

  return {
    // ── Conta ──────────────────────────────────────────────────────────────
    statusConta: () => req<{ general: string; commercialInfo?: string; bankAccountInfo?: string; documentation?: string }>("GET", "/myAccount/status"),
    chavesPix: () => req<Lista<{ type: string; status: string }>>("GET", "/pix/addressKeys?limit=20"),

    // ── Clientes ───────────────────────────────────────────────────────────
    async buscarClientePorReferencia(referencia: string): Promise<ClienteAsaas | null> {
      const l = await req<Lista<ClienteAsaas>>("GET", `/customers?externalReference=${encodeURIComponent(referencia)}&limit=10`);
      return l.data.find((c) => !c.deleted) ?? null;
    },
    criarCliente: (c: NovoCliente) => req<ClienteAsaas>("POST", "/customers", c),
    atualizarCliente: async (clienteId: string, c: Partial<NovoCliente>) => req<ClienteAsaas>("POST", `/customers/${id(clienteId)}`, c),
    /** Avisos do Asaas ao cliente: só por e-mail (SMS, WhatsApp e ligação desligados). */
    async avisosSoPorEmail(clienteId: string): Promise<void> {
      const l = await req<Lista<Aviso>>("GET", `/customers/${id(clienteId)}/notifications`);
      if (!l.data.length) return;
      await req("PUT", "/notifications/batch", {
        customer: clienteId,
        notifications: l.data.map((a) => ({
          id: a.id,
          enabled: a.enabled,
          emailEnabledForCustomer: true,
          smsEnabledForCustomer: false,
          whatsappEnabledForCustomer: false,
          phoneCallEnabledForCustomer: false,
        })),
      });
    },

    // ── Cobranças ──────────────────────────────────────────────────────────
    criarCobranca: (c: NovaCobranca) => req<PagamentoAsaas>("POST", "/payments", c),
    buscarCobranca: async (pagamentoId: string) => req<PagamentoAsaas>("GET", `/payments/${id(pagamentoId)}`),
    async cobrancasPorReferencia(referencia: string): Promise<PagamentoAsaas[]> {
      return (await req<Lista<PagamentoAsaas>>("GET", `/payments?externalReference=${encodeURIComponent(referencia)}&limit=20`)).data;
    },
    atualizarValor: async (pagamentoId: string, valor: number) => req<PagamentoAsaas>("PUT", `/payments/${id(pagamentoId)}`, { value: valor }),
    apagarCobranca: async (pagamentoId: string) => req<{ deleted: boolean; id: string }>("DELETE", `/payments/${id(pagamentoId)}`),
    pixQrCode: async (pagamentoId: string) => req<{ encodedImage: string; payload: string; expirationDate: string }>("GET", `/payments/${id(pagamentoId)}/pixQrCode`),
    linhaDigitavel: async (pagamentoId: string) => req<{ identificationField: string; nossoNumero: string; barCode: string }>("GET", `/payments/${id(pagamentoId)}/identificationField`),

    // ── Avisos automáticos (webhook) ───────────────────────────────────────
    listarWebhooks: async () => (await req<Lista<WebhookAsaas>>("GET", "/webhooks")).data,
    criarWebhook: (w: Omit<WebhookAsaas, "id"> & { authToken: string; apiVersion: 3; sendType: "SEQUENTIALLY" }) => req<WebhookAsaas>("POST", "/webhooks", w),
    atualizarWebhook: async (webhookId: string, w: Partial<WebhookAsaas> & { authToken?: string }) => req<WebhookAsaas>("PUT", `/webhooks/${id(webhookId)}`, w),

    // ── Só no sandbox: simula o pagamento (testes) ─────────────────────────
    confirmarNoSandbox: async (pagamentoId: string) => req<PagamentoAsaas>("POST", `/sandbox/payment/${id(pagamentoId)}/confirm`),
  };
}

export type Asaas = ReturnType<typeof criarAsaas>;
