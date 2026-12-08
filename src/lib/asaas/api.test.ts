import { describe, expect, it, vi } from "vitest";
import { AsaasErro, criarAsaas } from "./api";

type Chamada = { url: string; init: RequestInit };

function fetchFalso(respostas: (c: Chamada) => Response | Promise<Response>) {
  const chamadas: Chamada[] = [];
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const c = { url: String(url), init: init ?? {} };
    chamadas.push(c);
    return respostas(c);
  }) as unknown as typeof fetch;
  return { f, chamadas };
}
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

describe("cliente da API do Asaas", () => {
  it("manda a chave no cabeçalho access_token e o corpo em JSON", async () => {
    const { f, chamadas } = fetchFalso(() => json({ id: "pay_1", status: "PENDING" }));
    const api = criarAsaas({ apiUrl: "https://api-sandbox.asaas.com/v3/", apiKey: "$aact_teste", fetch: f });
    await api.criarCobranca({ customer: "cus_1", billingType: "UNDEFINED", value: 99.9, dueDate: "2026-12-10", description: "x", externalReference: "m1" });
    expect(chamadas[0].url).toBe("https://api-sandbox.asaas.com/v3/payments");
    expect(chamadas[0].init.method).toBe("POST");
    expect((chamadas[0].init.headers as Record<string, string>).access_token).toBe("$aact_teste");
    expect(JSON.parse(String(chamadas[0].init.body))).toMatchObject({ value: 99.9, billingType: "UNDEFINED" });
  });

  it("erro do Asaas vira AsaasErro com a mensagem dele", async () => {
    const { f } = fetchFalso(() => json({ errors: [{ code: "invalid_value", description: "O valor deve ser maior que zero." }] }, 400));
    const api = criarAsaas({ apiUrl: "https://x/v3", apiKey: "k", fetch: f });
    const e = await api.buscarCobranca("pay_1").catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AsaasErro);
    expect(e).toMatchObject({ status: 400, codigo: "invalid_value", message: "O valor deve ser maior que zero." });
  });

  it("chave recusada (401) explica o que conferir", async () => {
    const { f } = fetchFalso(() => new Response("", { status: 401 }));
    const api = criarAsaas({ apiUrl: "https://x/v3", apiKey: "k", fetch: f });
    await expect(api.statusConta()).rejects.toThrow(/recusou a chave da API \(ASAAS_API_KEY\)/);
  });

  it("sem resposta (rede/tempo esgotado) vira erro claro", async () => {
    const { f } = fetchFalso(() => {
      throw new TypeError("fetch failed");
    });
    const api = criarAsaas({ apiUrl: "https://x/v3", apiKey: "k", fetch: f });
    await expect(api.statusConta()).rejects.toMatchObject({ status: 0, message: "O Asaas não respondeu a tempo. Tente de novo em instantes." });
  });

  it("recusa id estranho antes de montar a URL", async () => {
    const { f, chamadas } = fetchFalso(() => json({}));
    const api = criarAsaas({ apiUrl: "https://x/v3", apiKey: "k", fetch: f });
    await expect(api.buscarCobranca("../customers")).rejects.toThrow(/Identificador do Asaas inválido/);
    expect(chamadas).toHaveLength(0);
  });

  it("avisos só por e-mail: desliga SMS, WhatsApp e ligação, mantendo o que estava ligado", async () => {
    const { f, chamadas } = fetchFalso((c) =>
      c.url.endsWith("/notifications")
        ? json({ data: [{ id: "not_1", enabled: true }, { id: "not_2", enabled: false }] })
        : json({ notifications: [] }),
    );
    const api = criarAsaas({ apiUrl: "https://x/v3", apiKey: "k", fetch: f });
    await api.avisosSoPorEmail("cus_1");
    expect(chamadas[1].url).toBe("https://x/v3/notifications/batch");
    expect(chamadas[1].init.method).toBe("PUT");
    expect(JSON.parse(String(chamadas[1].init.body))).toEqual({
      customer: "cus_1",
      notifications: [
        { id: "not_1", enabled: true, emailEnabledForCustomer: true, smsEnabledForCustomer: false, whatsappEnabledForCustomer: false, phoneCallEnabledForCustomer: false },
        { id: "not_2", enabled: false, emailEnabledForCustomer: true, smsEnabledForCustomer: false, whatsappEnabledForCustomer: false, phoneCallEnabledForCustomer: false },
      ],
    });
  });

  it("cliente pela referência ignora clientes apagados", async () => {
    const { f, chamadas } = fetchFalso(() => json({ data: [{ id: "cus_velho", deleted: true }, { id: "cus_bom" }] }));
    const api = criarAsaas({ apiUrl: "https://x/v3", apiKey: "k", fetch: f });
    expect((await api.buscarClientePorReferencia("loja 1"))?.id).toBe("cus_bom");
    expect(chamadas[0].url).toBe("https://x/v3/customers?externalReference=loja%201&limit=10");
  });
});
