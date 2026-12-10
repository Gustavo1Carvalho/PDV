import "server-only";
import { criarAsaas, type Asaas } from "./api";
import { ambienteAsaas, asaasPermitido, normalizarChave, problemaTokenAviso, type AmbienteAsaas } from "./regras";

/**
 * Configuração do Asaas, lida do .env.local (ou das variáveis do servidor).
 * Este módulo quebra o build se for importado no navegador: a chave nunca sai
 * do servidor.
 */
export type ConfigAsaas = {
  apiUrl: string;
  apiKey: string;
  /** Senha dos avisos, só quando está válida (ver problemaToken). */
  webhookToken: string | null;
  /** O que está errado com o ASAAS_WEBHOOK_TOKEN, em português (null = está boa). */
  problemaToken: string | null;
  ambiente: AmbienteAsaas;
};

export function configAsaas(): ConfigAsaas | null {
  const apiKey = normalizarChave(process.env.ASAAS_API_KEY ?? "");
  const apiUrl = (process.env.ASAAS_API_URL ?? "").trim();
  if (!apiKey.startsWith("$aact_") || !/^https?:\/\//.test(apiUrl)) return null;
  // Asaas sandbox + banco de produção: desligado (o "Pagar" volta a ser pelo WhatsApp).
  if (!asaasPermitido({ supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL, apiUrl, apiKey })) return null;
  const problemaToken = problemaTokenAviso(process.env.ASAAS_WEBHOOK_TOKEN);
  const webhookToken = problemaToken ? null : (process.env.ASAAS_WEBHOOK_TOKEN ?? "").trim();
  return { apiUrl, apiKey, webhookToken, problemaToken, ambiente: ambienteAsaas(apiUrl) };
}

/** Cliente da API do Asaas, ou null se ainda não estiver configurado (aí o "Pagar" volta a ser pelo WhatsApp). */
export function asaas(): Asaas | null {
  const c = configAsaas();
  return c ? criarAsaas({ apiUrl: c.apiUrl, apiKey: c.apiKey }) : null;
}

/** Endereço que o Asaas chama a cada aviso (o sistema precisa estar publicado em https). */
export function urlDoAviso(): string {
  return `${(process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "")}/api/asaas/webhook`;
}

export type StatusAsaas =
  | { configurado: false }
  | {
      configurado: true;
      ambiente: ConfigAsaas["ambiente"];
      conta: "aprovada" | "pendente" | "erro";
      erro?: string;
      pixAtiva: boolean;
      tokenAviso: boolean;
      problemaToken: string | null;
      urlAviso: string;
      publicado: boolean;
      aviso: { ligado: boolean; interrompido: boolean } | null;
    };

/** Situação da integração para o painel do administrador (nunca mostra a chave). */
export async function statusAsaas(): Promise<StatusAsaas> {
  const c = configAsaas();
  const a = asaas();
  if (!c || !a) return { configurado: false };
  const urlAviso = urlDoAviso();
  const base = { configurado: true as const, ambiente: c.ambiente, tokenAviso: c.webhookToken !== null, problemaToken: c.problemaToken, urlAviso, publicado: urlAviso.startsWith("https://") };
  try {
    const [conta, pix, hooks] = await Promise.all([a.statusConta(), a.chavesPix().catch(() => ({ data: [] })), a.listarWebhooks().catch(() => [])]);
    const meu = hooks.find((w) => w.url === urlAviso);
    return {
      ...base,
      conta: conta.general === "APPROVED" ? "aprovada" : "pendente",
      pixAtiva: pix.data.some((k) => k.status === "ACTIVE"),
      aviso: meu ? { ligado: meu.enabled, interrompido: meu.interrupted } : null,
    };
  } catch (e) {
    return { ...base, conta: "erro", erro: e instanceof Error ? e.message : String(e), pixAtiva: false, aviso: null };
  }
}
