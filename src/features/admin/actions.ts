"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirAdminSaas } from "@/lib/auth";
import { normalizarCNPJ, somenteDigitos, validarDocumento, validarTelefone } from "@/lib/br";
import { publicEnv } from "@/lib/env";
import { mensagemDoBanco } from "@/lib/erros";
import { formatData } from "@/lib/format";
import { errosDeCampo } from "@/lib/forms";
import { SEGMENTOS } from "@/lib/segmentos";
import { createClient } from "@/lib/supabase/server";
import { processarEvento, sincronizarLoja, type EventoAsaas } from "@/features/assinatura/pagamento.server";
import { EVENTOS_WEBHOOK } from "@/lib/asaas/regras";
import { asaas, configAsaas, urlDoAviso } from "@/lib/asaas/servidor";
import { criarLojaSchema } from "@/features/lojas/schemas";

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; erro?: string; campos?: Record<string, string> };

type ErroBanco = { code?: string; message: string; details?: string | null; hint?: string | null };

/**
 * Mensagem de erro do painel do administrador. Erros de negócio (em português)
 * passam como estão; qualquer outro é registrado no log do servidor e explicado
 * com o detalhe técnico (só o administrador vê esta tela).
 */
function explicarErro(error: ErroBanco | null, oQue: string): string {
  if (error && (error.code === "P0001" || error.code === "42501")) return mensagemDoBanco(error);
  console.error(`[admin] Não foi possível ${oQue}:`, error);
  if (!error) return `Não foi possível ${oQue}. Tente de novo em instantes.`;
  return `Não foi possível ${oQue}: o banco de dados recusou e nada foi alterado. Resposta do banco: “${error.message}”${error.code ? ` (código ${error.code})` : ""}.`;
}

const opcional = (v: unknown) => (v === "" || v === null ? undefined : v);
const data = z.preprocess(opcional, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.").optional());
/** "2,5" ou "2.5" → 2.5; vazio → 0 */
const decimal = (v: unknown) => (typeof v === "string" ? (v.trim() === "" ? 0 : Number(v.trim().replace(",", "."))) : v);
const observacao = z.preprocess(opcional, z.string().trim().max(300, "Observação muito longa (até 300 letras).").optional());

// ── Link de acesso do dono ───────────────────────────────────────────────────
export type LinkDono = { link: string; mensagem: string; whatsapp: string; expiraEm: string };

function montarLink(token: string, expiraEm: string, loja: string, dono: string, whatsapp: string): LinkDono {
  const link = `${publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/convite/${token}`;
  const mensagem =
    `Olá, ${dono.split(" ")[0]}! A sua loja ${loja} já está no Balcão PDV.\n\n` +
    `Crie o seu acesso de dono por este link (vale até ${formatData(expiraEm)}, uma vez só):\n${link}`;
  return { link, mensagem, whatsapp: `https://wa.me/55${whatsapp}?text=${encodeURIComponent(mensagem)}`, expiraEm };
}

// ── Cadastrar loja ───────────────────────────────────────────────────────────
const cadastroSchema = z.object({
  nome: criarLojaSchema.shape.nome,
  segmento: z.enum(SEGMENTOS, "Escolha o tipo de loja."),
  cnpj: criarLojaSchema.shape.cnpj,
  telefone: criarLojaSchema.shape.telefone,
  donoNome: z.string().trim().min(2, "Nome do dono: pelo menos 2 letras.").max(80, "Nome muito longo."),
  donoEmail: z.email("E-mail inválido.").transform((e) => e.trim().toLowerCase()),
  donoWhatsapp: z.string().transform(somenteDigitos).refine(validarTelefone, "WhatsApp inválido. Use DDD + número."),
  donoDocumento: z.string().transform(normalizarCNPJ).refine(validarDocumento, "CPF ou CNPJ inválido."),
  planoId: z.uuid("Escolha o plano."),
  ciclo: z.enum(["mensal", "anual"]),
  /** valor combinado só para esta loja; vazio = valor do plano */
  valor: z.preprocess(opcional, z.number().int().positive("Valor inválido.").optional()),
  desconto: z.number().int().min(0).default(0),
  descontoMeses: z.preprocess(opcional, z.coerce.number().int().min(1, "De 1 a 36 meses.").max(36, "De 1 a 36 meses.").optional()),
  diaVencimento: z.preprocess(opcional, z.coerce.number("Escolha o dia do vencimento.").int().min(1, "De 1 a 28.").max(28, "De 1 a 28.")),
  cortesiaAte: data,
  observacao,
  /** começa com o catálogo de exemplo do segmento (padrão: não) */
  exemplos: z.boolean().default(false),
});

export async function cadastrarLoja(dados: z.input<typeof cadastroSchema>): Promise<Resultado<{ lojaId: string; link: LinkDono }>> {
  await exigirAdminSaas();
  const p = cadastroSchema.safeParse(dados);
  if (!p.success) return { ok: false, campos: errosDeCampo(p.error) };
  const d = p.data;

  const supabase = await createClient();
  const { data: r, error } = await supabase.rpc("admin_cadastrar_loja", {
    p: {
      nome: d.nome,
      segmento: d.segmento,
      cnpj: d.cnpj ?? null,
      telefone: d.telefone ?? null,
      dono_nome: d.donoNome,
      dono_email: d.donoEmail,
      dono_whatsapp: d.donoWhatsapp,
      dono_documento: d.donoDocumento,
      plano_id: d.planoId,
      ciclo: d.ciclo,
      valor_centavos: d.valor ?? null,
      desconto_centavos: d.desconto,
      desconto_meses: d.desconto > 0 ? (d.descontoMeses ?? null) : null,
      dia_vencimento: d.diaVencimento,
      cortesia_ate: d.cortesiaAte ?? null,
      observacao: d.observacao ?? null,
      exemplos: d.exemplos,
    },
  });
  if (error || !r) return { ok: false, erro: explicarErro(error, "cadastrar a loja") };
  const c = r as { loja_id: string; token: string; expira_em: string };
  refresh();
  return { ok: true, lojaId: c.loja_id, link: montarLink(c.token, c.expira_em, d.nome, d.donoNome, d.donoWhatsapp) };
}

/** Novo link do dono (o anterior deixa de valer). */
export async function novoLinkDono(lojaId: string): Promise<Resultado<{ link: LinkDono }>> {
  await exigirAdminSaas();
  if (!z.uuid().safeParse(lojaId).success) return { ok: false, erro: "Loja não encontrada." };
  const supabase = await createClient();
  const { data: r, error } = await supabase.rpc("admin_link_dono", { p_loja: lojaId });
  if (error || !r) return { ok: false, erro: explicarErro(error, "gerar o link") };
  const c = r as { token: string; expira_em: string };
  const { data: info } = await supabase.rpc("admin_loja", { p_loja: lojaId });
  const loja = info as unknown as { loja: { nome: string }; assinatura: { dono: { nome: string; whatsapp: string } } };
  refresh();
  return { ok: true, link: montarLink(c.token, c.expira_em, loja.loja.nome, loja.assinatura.dono.nome, loja.assinatura.dono.whatsapp) };
}

// ── Ações na loja ────────────────────────────────────────────────────────────
const ACOES = [
  "liberar",
  "regras_normais",
  "bloquear",
  "cortesia",
  "encerrar_cortesia",
  "mudar_valor",
  "valor_do_plano",
  "desconto",
  "trocar_plano",
  "cancelar_troca_plano",
  "vencimento",
  "dono",
  "registrar_pagamento",
  "cancelar_mensalidade",
] as const;
export type AcaoLoja = (typeof ACOES)[number];

const acaoSchema = z.object({
  lojaId: z.uuid(),
  acao: z.enum(ACOES),
  dados: z.record(z.string(), z.unknown()).default({}),
  observacao: z.string().trim().min(3, "Escreva uma observação (o motivo).").max(300, "Observação muito longa (até 300 letras)."),
});

export async function acaoLoja(entrada: z.input<typeof acaoSchema>): Promise<Resultado<{ aviso?: string }>> {
  await exigirAdminSaas();
  const p = acaoSchema.safeParse(entrada);
  if (!p.success) return { ok: false, campos: errosDeCampo(p.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_acao_loja", {
    p_loja: p.data.lojaId,
    p_acao: p.data.acao,
    p: p.data.dados as never,
    p_observacao: p.data.observacao,
  });
  if (error) return { ok: false, erro: explicarErro(error, "fazer esta ação") };
  // Cobrança do Asaas de mensalidade cancelada ou paga à mão não pode continuar aberta.
  let aviso: string | undefined;
  if (MEXEM_NO_ASAAS.has(p.data.acao)) {
    const problemas = await sincronizarLoja(p.data.lojaId, { cliente: p.data.acao === "dono" });
    if (problemas.length) {
      console.error("[admin] Asaas não sincronizado:", problemas);
      aviso = `Feito no sistema, mas o Asaas não foi atualizado: ${problemas.join("; ")}. Confira no painel do Asaas.`;
    }
  }
  refresh();
  return { ok: true, aviso };
}

/** Ações que precisam ser repetidas no Asaas (apagar cobrança, atualizar dados do dono). */
const MEXEM_NO_ASAAS = new Set<AcaoLoja>(["registrar_pagamento", "cancelar_mensalidade", "cortesia", "dono"]);

// ── Planos ───────────────────────────────────────────────────────────────────
const limite = z.preprocess(opcional, z.coerce.number().int("Use um número inteiro.").min(1, "Pelo menos 1 (ou deixe vazio para sem limite).").optional());

const planoSchema = z.object({
  id: z.preprocess(opcional, z.uuid().optional()),
  nome: z.string().trim().min(2, "Nome: de 2 a 40 letras.").max(40, "Nome: de 2 a 40 letras."),
  descricao: z.preprocess(opcional, z.string().trim().max(200, "Descrição: até 200 letras.").optional()),
  valorMensal: z.number().int().positive("Informe o valor mensal."),
  valorAnual: z.preprocess((v) => (v === 0 ? undefined : opcional(v)), z.number().int().positive().optional()),
  segmentos: z.array(z.enum(SEGMENTOS)),
  maxCaixas: limite,
  maxUsuarios: limite,
  ativo: z.boolean(),
  aplicarLojas: z.boolean().default(false),
  observacao,
});

export async function salvarPlano(dados: z.input<typeof planoSchema>): Promise<Resultado> {
  await exigirAdminSaas();
  const p = planoSchema.safeParse(dados);
  if (!p.success) return { ok: false, campos: errosDeCampo(p.error) };
  const d = p.data;
  if (d.id && !d.observacao) return { ok: false, campos: { observacao: "Escreva uma observação (o motivo da mudança)." } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_salvar_plano", {
    p: {
      id: d.id ?? null,
      nome: d.nome,
      descricao: d.descricao ?? null,
      valor_mensal: d.valorMensal,
      valor_anual: d.valorAnual ?? null,
      segmentos: d.segmentos,
      max_caixas: d.maxCaixas ?? null,
      max_usuarios: d.maxUsuarios ?? null,
      ativo: d.ativo,
      aplicar_lojas: d.aplicarLojas,
      observacao: d.observacao ?? null,
    },
  });
  if (error) return { ok: false, erro: explicarErro(error, "salvar o plano") };
  refresh();
  return { ok: true };
}

// ── Configurações ────────────────────────────────────────────────────────────
const configSchema = z.object({
  carenciaDias: z.coerce.number("Informe a carência.").int().min(1, "De 1 a 60 dias.").max(60, "De 1 a 60 dias."),
  avisoDias: z.coerce.number("Informe o aviso.").int().min(0, "De 0 a 15 dias.").max(15, "De 0 a 15 dias."),
  antecedenciaDias: z.coerce.number("Informe a antecedência.").int().min(1, "De 1 a 30 dias.").max(30, "De 1 a 30 dias."),
  multa: z.preprocess(decimal, z.number("Use um número, por exemplo 2.").min(0, "De 0 a 10%.").max(10, "De 0 a 10%.")),
  juros: z.preprocess(decimal, z.number("Use um número, por exemplo 1.").min(0, "De 0 a 10% ao mês.").max(10, "De 0 a 10% ao mês.")),
  whatsapp: z.preprocess(
    opcional,
    z
      .string()
      .transform(somenteDigitos)
      .transform((n) => (n.length > 11 && n.startsWith("55") ? n.slice(2) : n))
      .refine(validarTelefone, "WhatsApp inválido. Use DDD + número.")
      .optional(),
  ),
});

export async function salvarConfig(dados: z.input<typeof configSchema>): Promise<Resultado> {
  await exigirAdminSaas();
  const p = configSchema.safeParse(dados);
  if (!p.success) return { ok: false, campos: errosDeCampo(p.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_salvar_config", {
    p: {
      carencia_dias: p.data.carenciaDias,
      aviso_dias: p.data.avisoDias,
      antecedencia_dias: p.data.antecedenciaDias,
      multa_percentual: p.data.multa,
      juros_mensal_percentual: p.data.juros,
      whatsapp_comercial: p.data.whatsapp ?? null,
    },
  });
  if (error) {
    // O banco diz qual campo está errado no HINT (ex.: "carenciaDias").
    const campo = error.code === "P0001" && error.hint && error.hint in configSchema.shape ? error.hint : null;
    if (campo) return { ok: false, campos: { [campo]: error.message } };
    return { ok: false, erro: explicarErro(error, "salvar as configurações") };
  }
  refresh();
  return { ok: true };
}

// ── Asaas: alertas, avisos e aviso automático ────────────────────────────────
export async function resolverAlerta(id: number): Promise<Resultado> {
  await exigirAdminSaas();
  if (!Number.isInteger(id) || id <= 0) return { ok: false, erro: "Alerta não encontrado." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_resolver_alerta", { p_id: id });
  if (error) return { ok: false, erro: explicarErro(error, "marcar o alerta como resolvido") };
  refresh();
  return { ok: true };
}

/** Processa de novo um aviso do Asaas que deu erro (busca o pagamento de novo no Asaas). */
export async function reprocessarAviso(id: string): Promise<Resultado<{ resultado: string }>> {
  await exigirAdminSaas();
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return { ok: false, erro: "Aviso não encontrado." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_asaas_evento", { p_id: id });
  if (error) return { ok: false, erro: explicarErro(error, "ler o aviso") };
  if (!data) return { ok: false, erro: "Aviso não encontrado." };
  const resultado = await processarEvento(data as unknown as EventoAsaas, { reprocessar: true });
  refresh();
  if (resultado === "erro") return { ok: false, erro: "Deu erro de novo. Veja a mensagem na lista de avisos." };
  return { ok: true, resultado };
}

/**
 * Liga o aviso automático do Asaas (webhook) apontando para este sistema.
 * Só funciona com o sistema publicado (endereço https público): o Asaas não
 * alcança o localhost.
 */
export async function ligarAvisoAsaas(): Promise<Resultado<{ url: string }>> {
  const admin = await exigirAdminSaas();
  const cfg = configAsaas();
  const a = asaas();
  if (!cfg || !a) return { ok: false, erro: "O Asaas não está configurado (ASAAS_API_KEY e ASAAS_API_URL)." };
  // Confere a senha antes de mandar ao Asaas (ele recusa acima de 255 caracteres).
  if (cfg.problemaToken || !cfg.webhookToken) {
    return { ok: false, erro: `${cfg.problemaToken ?? "Falta o ASAAS_WEBHOOK_TOKEN nas variáveis do servidor."} Troque a variável no Netlify e publique de novo.` };
  }
  const url = urlDoAviso();
  if (!url.startsWith("https://")) return { ok: false, erro: "O aviso automático só pode ser ligado com o sistema publicado (endereço https)." };
  try {
    const existente = (await a.listarWebhooks()).find((w) => w.url === url);
    const dados = { name: "Balcão PDV", url, email: admin.email ?? "", enabled: true, interrupted: false, events: [...EVENTOS_WEBHOOK], authToken: cfg.webhookToken };
    if (existente) await a.atualizarWebhook(existente.id, dados);
    else await a.criarWebhook({ ...dados, apiVersion: 3, sendType: "SEQUENTIALLY" });
  } catch (e) {
    return { ok: false, erro: `O Asaas recusou: ${e instanceof Error ? e.message : String(e)}` };
  }
  refresh();
  return { ok: true, url };
}
