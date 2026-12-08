import "server-only";
import { AsaasErro, type Asaas } from "@/lib/asaas/api";
import {
  cobrancaAberta,
  dataDoPagamento,
  descricaoCobranca,
  formaDoPagamento,
  paraCentavos,
  paraReais,
  situacaoDoPagamento,
  vencimentoNoAsaas,
  type PagamentoAsaas,
} from "@/lib/asaas/regras";
import { asaas } from "@/lib/asaas/servidor";
import { diaSP } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Mensalidades pagas pelo Asaas. Só roda no servidor, com a chave secreta do
 * Supabase (funções "_asaas" do banco) e a chave do Asaas. Quem chama confere
 * antes se a pessoa pode pagar (mensalidade_para_pagar) ou se é o administrador.
 */

type DadosCobranca = {
  mensalidade: { id: string; loja_id: string; vencimento: string; ciclo: "mensal" | "anual"; plano: string; valor: number; status: "aberta" | "paga" | "cancelada"; asaas_id: string | null; link: string | null };
  loja: { id: string; nome: string };
  cliente: { asaas_id: string | null; nome: string; email: string; whatsapp: string; documento: string };
  config: { multa: number; juros: number };
};

export type ResultadoAplicar = "baixada" | "ja_baixada" | "duplicado" | "em_cancelada" | "reaberta" | "desvinculada" | "sem_mensalidade" | "ignorado";

export class PagamentoErro extends Error {}

function api(): Asaas {
  const a = asaas();
  if (!a) throw new PagamentoErro("O pagamento pelo sistema ainda não está configurado.");
  return a;
}

async function dados(mensalidadeId: string): Promise<DadosCobranca> {
  const db = createAdminClient();
  const { data, error } = await db.rpc("_asaas_dados_cobranca", { p_mensalidade: mensalidadeId });
  if (error) throw new Error(`Não foi possível ler a mensalidade: ${error.message}`);
  if (!data) throw new PagamentoErro("Mensalidade não encontrada.");
  return data as unknown as DadosCobranca;
}

/** Aplica no banco a situação de um pagamento lido do Asaas (idempotente). */
export async function aplicarPagamento(p: PagamentoAsaas, a: Asaas = api()): Promise<ResultadoAplicar> {
  const s = situacaoDoPagamento(p);
  if (!s) return "ignorado";
  const db = createAdminClient();
  const { data, error } = await db.rpc("_asaas_aplicar", {
    p: {
      pagamento_id: p.id,
      referencia: p.externalReference ?? null,
      situacao: s.situacao,
      motivo: s.motivo ?? null,
      forma: formaDoPagamento(p.billingType),
      pago_em: dataDoPagamento(p),
      valor_centavos: paraCentavos(p.value),
      comprovante: p.transactionReceiptUrl ?? null,
    },
  });
  if (error) throw new Error(`Não foi possível registrar o pagamento: ${error.message}`);
  const r = data as { resultado: ResultadoAplicar; apagar_no_asaas?: string | null };
  // Pagou uma cobrança antiga com outra mais nova aberta: a nova não pode mais ser paga.
  if (r.apagar_no_asaas) {
    await a.apagarCobranca(r.apagar_no_asaas).catch((e) => console.error("[asaas] Não foi possível apagar a cobrança repetida:", e));
  }
  return r.resultado;
}

/** Cliente do Asaas da loja (cria na 1ª vez, com avisos só por e-mail). */
async function garantirCliente(a: Asaas, d: DadosCobranca): Promise<string> {
  if (d.cliente.asaas_id) return d.cliente.asaas_id;
  const existente = await a.buscarClientePorReferencia(d.loja.id);
  const cliente =
    existente ??
    (await a.criarCliente({
      name: d.cliente.nome,
      cpfCnpj: d.cliente.documento,
      email: d.cliente.email,
      mobilePhone: d.cliente.whatsapp,
      company: d.loja.nome,
      externalReference: d.loja.id,
      notificationDisabled: false,
    }));
  await a.avisosSoPorEmail(cliente.id);
  const { error } = await createAdminClient().rpc("_asaas_salvar_cliente", { p_loja: d.loja.id, p_cliente: cliente.id });
  if (error) throw new Error(`Não foi possível guardar o cliente do Asaas: ${error.message}`);
  return cliente.id;
}

export type Cobranca = { paga: true } | { paga: false; pagamento: PagamentoAsaas };

/**
 * Cobrança do Asaas pronta para pagar: reaproveita a que já existe (ajustando o
 * valor, se mudou) ou cria uma nova. Se descobrir que já foi paga, baixa.
 */
export async function prepararCobranca(mensalidadeId: string): Promise<Cobranca> {
  const a = api();
  const d = await dados(mensalidadeId);
  const m = d.mensalidade;
  if (m.status === "paga") return { paga: true };
  if (m.status !== "aberta") throw new PagamentoErro("Esta mensalidade não está mais em aberto.");

  const clienteId = await garantirCliente(a, d);

  // 1. A cobrança guardada ainda serve?
  if (m.asaas_id) {
    const atual = await a.buscarCobranca(m.asaas_id);
    const s = situacaoDoPagamento(atual);
    if (s?.situacao === "paga") {
      await aplicarPagamento(atual, a);
      return { paga: true };
    }
    if (cobrancaAberta(atual) && atual.customer === clienteId) {
      if (paraCentavos(atual.value) !== m.valor && atual.status === "PENDING") return { paga: false, pagamento: await a.atualizarValor(atual.id, paraReais(m.valor)) };
      return { paga: false, pagamento: atual };
    }
    // Estornada, apagada ou de outro cliente: cria outra abaixo.
  }

  // 2. Criada antes, mas o vínculo não chegou a ser salvo (ex.: queda no meio)?
  const porReferencia = (await a.cobrancasPorReferencia(m.id)).filter((p) => !p.deleted && p.id !== m.asaas_id);
  const jaPaga = porReferencia.find((p) => situacaoDoPagamento(p)?.situacao === "paga");
  if (jaPaga) {
    await aplicarPagamento(jaPaga, a);
    return { paga: true };
  }
  let pagamento = porReferencia.find((p) => cobrancaAberta(p) && p.customer === clienteId && paraCentavos(p.value) === m.valor);

  // 3. Cria.
  if (!pagamento) {
    pagamento = await a.criarCobranca({
      customer: clienteId,
      billingType: "UNDEFINED",
      value: paraReais(m.valor),
      dueDate: vencimentoNoAsaas(m.vencimento, diaSP()),
      description: descricaoCobranca({ loja: d.loja.nome, plano: m.plano, ciclo: m.ciclo, vencimento: m.vencimento }),
      externalReference: m.id,
      ...(d.config.multa > 0 ? { fine: { value: Number(d.config.multa), type: "PERCENTAGE" as const } } : {}),
      ...(d.config.juros > 0 ? { interest: { value: Number(d.config.juros) } } : {}),
    });
  }
  const { data: salvo, error } = await createAdminClient().rpc("_asaas_salvar_cobranca", {
    p_mensalidade: m.id,
    p_asaas_id: pagamento.id,
    p_link: pagamento.invoiceUrl ?? "",
  });
  if (error) throw new Error(`Não foi possível guardar a cobrança: ${error.message}`);
  if (!salvo) {
    // Foi paga ou cancelada enquanto isso: a cobrança nova não pode ficar aberta no Asaas.
    await a.apagarCobranca(pagamento.id).catch(() => undefined);
    throw new PagamentoErro("Esta mensalidade não está mais em aberto. Atualize a página.");
  }
  return { paga: false, pagamento };
}

export type DetalhePagamento =
  | { forma: "pix"; imagem: string; copiaECola: string }
  | { forma: "boleto"; linha: string; pdf: string | null }
  | { forma: "cartao"; url: string };

/** O que mostrar na tela para pagar por Pix, boleto ou cartão. */
export async function detalhePagamento(p: PagamentoAsaas, forma: "pix" | "boleto" | "cartao"): Promise<DetalhePagamento> {
  const a = api();
  if (forma === "pix") {
    const q = await a.pixQrCode(p.id);
    return { forma, imagem: `data:image/png;base64,${q.encodedImage}`, copiaECola: q.payload };
  }
  if (forma === "boleto") {
    const b = await a.linhaDigitavel(p.id);
    return { forma, linha: b.identificationField, pdf: p.bankSlipUrl ?? null };
  }
  if (!p.invoiceUrl) throw new PagamentoErro("O Asaas não devolveu a página de pagamento com cartão.");
  return { forma, url: p.invoiceUrl };
}

/** Confere no Asaas se a mensalidade já foi paga (tela do Pix e "Já paguei"). */
export async function conferirPagamento(mensalidadeId: string): Promise<boolean> {
  const d = await dados(mensalidadeId);
  if (d.mensalidade.status === "paga") return true;
  if (d.mensalidade.status !== "aberta" || !d.mensalidade.asaas_id) return false;
  const a = api();
  const p = await a.buscarCobranca(d.mensalidade.asaas_id);
  const r = await aplicarPagamento(p, a);
  return r === "baixada" || r === "ja_baixada";
}

/**
 * Depois de uma ação do administrador: cobranças do Asaas de mensalidades
 * canceladas ou pagas à mão são apagadas (para o dono não pagar de novo), e o
 * cliente do Asaas recebe os dados novos do dono. Devolve os problemas (vazio = tudo certo).
 */
export async function sincronizarLoja(lojaId: string, opcoes: { cliente?: boolean } = {}): Promise<string[]> {
  const a = asaas();
  if (!a) return [];
  const db = createAdminClient();
  const problemas: string[] = [];

  const { data: lista, error } = await db.rpc("_asaas_cobrancas_para_apagar", { p_loja: lojaId });
  if (error) return [`não foi possível ler as cobranças (${error.message})`];
  for (const c of lista ?? []) {
    try {
      const p = await a.buscarCobranca(c.asaas_id);
      if (situacaoDoPagamento(p)?.situacao === "paga") {
        await aplicarPagamento(p, a); // vira alerta de pagamento duplicado
      } else if (!p.deleted) {
        await a.apagarCobranca(p.id);
      }
      await db.rpc("_asaas_soltar_cobranca", { p_mensalidade: c.mensalidade_id, p_asaas_id: c.asaas_id });
    } catch (e) {
      problemas.push(`cobrança ${c.asaas_id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (opcoes.cliente) {
    const { data } = await db.rpc("_asaas_dados_cliente", { p_loja: lojaId });
    const c = data as { asaas_id: string | null; nome: string; email: string; whatsapp: string; documento: string; loja: string } | null;
    if (c?.asaas_id) {
      await a
        .atualizarCliente(c.asaas_id, { name: c.nome, email: c.email, mobilePhone: c.whatsapp, cpfCnpj: c.documento, company: c.loja })
        .catch((e) => problemas.push(`dados do dono: ${e instanceof Error ? e.message : String(e)}`));
    }
  }
  return problemas;
}

export type EventoAsaas = { id: string; event: string; payment?: { id?: string } | null };

/**
 * Aviso (webhook) do Asaas. Não confia no conteúdo: busca o pagamento de novo
 * no Asaas e aplica a situação real. O mesmo aviso só é processado uma vez.
 */
export async function processarEvento(ev: EventoAsaas, opcoes: { reprocessar?: boolean } = {}): Promise<ResultadoAplicar | "repetido" | "erro"> {
  const db = createAdminClient();
  const pagamentoId = ev.payment?.id ?? null;
  if (!opcoes.reprocessar) {
    const { data: novo, error } = await db.rpc("_asaas_registrar_evento", {
      p_id: ev.id,
      p_evento: ev.event,
      p_pagamento: pagamentoId ?? "",
      p_payload: ev as never,
    });
    // Sem conseguir registrar (banco fora do ar): erro, para o Asaas tentar de novo.
    if (error) throw new Error(`Não foi possível registrar o aviso: ${error.message}`);
    if (!novo) return "repetido";
  }

  let resultado: ResultadoAplicar | "erro";
  let erro: string | null = null;
  try {
    if (!pagamentoId || !ev.event.startsWith("PAYMENT_")) {
      resultado = "ignorado";
    } else {
      const a = api();
      resultado = await aplicarPagamento(await a.buscarCobranca(pagamentoId), a);
    }
  } catch (e) {
    resultado = "erro";
    erro = e instanceof AsaasErro || e instanceof Error ? e.message : String(e);
    console.error(`[asaas] Aviso ${ev.id} (${ev.event}) não processado:`, e);
  }
  await db.rpc("_asaas_concluir_evento", { p_id: ev.id, p_resultado: resultado === "erro" ? "" : resultado, p_erro: erro ?? "" });
  return resultado;
}
