"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirLoja } from "@/lib/auth";
import { somenteDigitos, validarTelefone } from "@/lib/br";
import { falhaPassageira, mensagemDoBanco } from "@/lib/erros";
import { SEGMENTO_INFO } from "@/lib/segmentos";
import { createClient } from "@/lib/supabase/server";
import type { PedidoVenda } from "./carrinho";
import type { CupomDados } from "./cupom";
import { getCupom } from "./queries";
import type { ClienteResumo, CreditoCliente } from "./tipos";

export type ResultadoVenda =
  | {
      ok: true;
      numero: number;
      troco: number;
      repetida: boolean;
      avisos: { produto: string; estoque: number }[];
      /** gerente/dono vendeu a prazo acima do limite do cliente */
      avisoCredito: string | null;
      cupom: CupomDados;
    }
  /** passageira: o banco não respondeu; a tela oferece "Tentar de novo" (a chave evita duplicar) */
  | { ok: false; erro: string; passageira?: boolean };

/**
 * Finaliza a venda. O banco recalcula preços, numera, baixa estoque e
 * ignora repetições da mesma chave (retry depois de queda de internet).
 */
export async function finalizarVenda(pedido: PedidoVenda): Promise<ResultadoVenda> {
  const { loja } = await exigirLoja();
  if (pedido.loja_id !== loja.id) {
    return { ok: false, erro: "A loja ativa mudou. Recarregue a página antes de vender." };
  }

  const supabase = await createClient();
  const { data, error, status } = await supabase.rpc("finalizar_venda", { p_venda: pedido });
  // Fica no registro do servidor (Netlify → Functions) para investigar falhas. Sem dados da venda.
  if (error) console.error("[finalizar_venda] erro do banco", { code: error.code, message: error.message, details: error.details, hint: error.hint });
  if (error && falhaPassageira(error, status)) return { ok: false, erro: "O sistema não respondeu a tempo.", passageira: true };
  if (error || !data) return { ok: false, erro: mensagemDoBanco(error, "Não foi possível registrar a venda. Tente de novo.") };

  const r = data as { venda_id: string; numero: number; troco_centavos: number; repetida: boolean; avisos: { produto: string; estoque: number }[]; aviso_credito?: string | null };
  const cupom = await getCupom(r.venda_id, SEGMENTO_INFO[loja.segmento].operadorLabel);
  refresh(); // atualiza estoques na tela
  return { ok: true, numero: r.numero, troco: r.troco_centavos, repetida: r.repetida, avisos: r.avisos ?? [], avisoCredito: r.aviso_credito ?? null, cupom };
}

/** Clientes ativos para a venda, com o saldo do fiado e o limite. */
export async function buscarClientes(termo: string): Promise<ClienteResumo[]> {
  const { loja } = await exigirLoja();
  const supabase = await createClient();
  const { data } = await supabase.rpc("listar_clientes", { p_loja: loja.id, p_busca: termo.trim() || undefined, p_situacao: "ativos", p_limite: 8, p_pagina: 0 });
  const linhas = (data as { linhas?: (ClienteResumo & { limite: number | null })[] } | null)?.linhas ?? [];
  return linhas.map((c) => ({ id: c.id, nome: c.nome, telefone: c.telefone, endereco: c.endereco, saldo: c.saldo, limite: c.limite }));
}

/** Saldo e limite atualizados (para avisar antes de vender a prazo). */
export async function creditoCliente(clienteId: string): Promise<CreditoCliente | null> {
  await exigirLoja();
  if (!z.uuid().safeParse(clienteId).success) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("credito_cliente", { p_cliente: clienteId });
  return (data as CreditoCliente | null) ?? null;
}

const clienteSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do cliente.").max(120),
  telefone: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().transform(somenteDigitos).refine(validarTelefone, "Telefone inválido. Use DDD + número.").optional(),
  ),
  endereco: z.string().trim().max(300).optional(),
});

/** Cadastro rápido no balcão (o resto dos dados se completa em Clientes). */
export async function criarCliente(dados: { nome: string; telefone?: string; endereco?: string }): Promise<{ ok: true; cliente: ClienteResumo } | { ok: false; erro: string }> {
  const { loja } = await exigirLoja();
  const parsed = clienteSchema.safeParse(dados);
  if (!parsed.success) return { ok: false, erro: parsed.error.issues[0].message };

  const supabase = await createClient();
  const d = parsed.data;
  const { data, error } = await supabase.rpc("salvar_cliente", {
    p_cliente: { loja_id: loja.id, nome: d.nome, telefone: d.telefone ?? null, endereco: d.endereco || null },
  });
  if (error || !data) return { ok: false, erro: mensagemDoBanco(error, "Não foi possível cadastrar o cliente.") };
  return { ok: true, cliente: { id: data, nome: d.nome.replace(/\s+/g, " "), telefone: d.telefone ?? null, endereco: d.endereco || null, saldo: 0, limite: null } };
}
