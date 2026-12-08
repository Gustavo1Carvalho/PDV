import { z } from "zod";
import { idAsaasValido, tokenIgual } from "@/lib/asaas/regras";
import { configAsaas } from "@/lib/asaas/servidor";
import { processarEvento } from "@/features/assinatura/pagamento.server";

/**
 * Avisos do Asaas (webhook): "pagamento recebido", "estornado" etc.
 *
 * - Só aceita aviso com o token secreto (ASAAS_WEBHOOK_TOKEN) no cabeçalho
 *   "asaas-access-token", que só o Asaas e o servidor conhecem.
 * - Não confia no conteúdo: busca o pagamento de novo no Asaas.
 * - O mesmo aviso só é processado uma vez.
 * - Responde 200 rápido mesmo quando o processamento falha (o erro fica no
 *   painel do administrador, com "Reprocessar"): assim a fila do Asaas não
 *   para. Só responde erro (e o Asaas tenta de novo) se nem deu para registrar.
 */
const eventoSchema = z.object({
  id: z.string().min(1).max(100),
  event: z.string().min(1).max(80),
  payment: z.object({ id: z.string().refine(idAsaasValido) }).passthrough().nullish(),
});

export async function POST(request: Request) {
  const cfg = configAsaas();
  if (!cfg?.webhookToken) return Response.json({ erro: "Pagamentos não configurados." }, { status: 503 });
  if (!tokenIgual(request.headers.get("asaas-access-token"), cfg.webhookToken)) {
    return Response.json({ erro: "Token inválido." }, { status: 401 });
  }

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return Response.json({ erro: "Aviso inválido." }, { status: 400 });
  }
  const ev = eventoSchema.safeParse(corpo);
  if (!ev.success) return Response.json({ erro: "Aviso inválido." }, { status: 400 });

  try {
    const resultado = await processarEvento(corpo as z.infer<typeof eventoSchema>);
    return Response.json({ ok: true, resultado });
  } catch (e) {
    console.error("[asaas] Aviso não registrado:", e);
    return Response.json({ erro: "Não foi possível registrar o aviso agora." }, { status: 500 });
  }
}
