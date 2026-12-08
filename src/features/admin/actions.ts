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

export async function acaoLoja(entrada: z.input<typeof acaoSchema>): Promise<Resultado> {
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
  refresh();
  return { ok: true };
}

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
