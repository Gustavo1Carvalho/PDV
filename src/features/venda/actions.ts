"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirLoja } from "@/lib/auth";
import { somenteDigitos, validarTelefone } from "@/lib/br";
import { mensagemDoBanco } from "@/lib/erros";
import { SEGMENTO_INFO } from "@/lib/segmentos";
import { createClient } from "@/lib/supabase/server";
import type { PedidoVenda } from "./carrinho";
import type { CupomDados } from "./cupom";
import { getCupom } from "./queries";
import type { ClienteResumo } from "./tipos";

export type ResultadoVenda =
  | { ok: true; numero: number; troco: number; repetida: boolean; avisos: { produto: string; estoque: number }[]; cupom: CupomDados }
  | { ok: false; erro: string };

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
  const { data, error } = await supabase.rpc("finalizar_venda", { p_venda: pedido });
  if (error || !data) return { ok: false, erro: mensagemDoBanco(error, "Não foi possível registrar a venda. Tente de novo.") };

  const r = data as { venda_id: string; numero: number; troco_centavos: number; repetida: boolean; avisos: { produto: string; estoque: number }[] };
  const cupom = await getCupom(r.venda_id, SEGMENTO_INFO[loja.segmento].operadorLabel);
  refresh(); // atualiza estoques na tela
  return { ok: true, numero: r.numero, troco: r.troco_centavos, repetida: r.repetida, avisos: r.avisos ?? [], cupom };
}

export async function buscarClientes(termo: string): Promise<ClienteResumo[]> {
  const { loja } = await exigirLoja();
  const t = termo.trim();
  const supabase = await createClient();
  let consulta = supabase.from("clientes").select("id, nome, telefone, endereco").eq("loja_id", loja.id).eq("ativo", true).order("nome").limit(8);
  if (t) {
    const digitos = somenteDigitos(t);
    // Escapa os curingas do PostgREST antes de montar o filtro.
    const seguro = t.replace(/[%,()]/g, " ");
    consulta = digitos.length >= 4
      ? consulta.or(`nome.ilike.%${seguro}%,telefone.like.%${digitos}%,documento.like.%${digitos}%`)
      : consulta.ilike("nome", `%${seguro}%`);
  }
  const { data } = await consulta;
  return data ?? [];
}

const clienteSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do cliente.").max(120),
  telefone: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().transform(somenteDigitos).refine(validarTelefone, "Telefone inválido. Use DDD + número.").optional(),
  ),
  endereco: z.string().trim().max(300).optional(),
});

export async function criarCliente(dados: { nome: string; telefone?: string; endereco?: string }): Promise<{ ok: true; cliente: ClienteResumo } | { ok: false; erro: string }> {
  const { loja } = await exigirLoja();
  const parsed = clienteSchema.safeParse(dados);
  if (!parsed.success) return { ok: false, erro: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clientes")
    .insert({ loja_id: loja.id, nome: parsed.data.nome, telefone: parsed.data.telefone ?? null, endereco: parsed.data.endereco || null })
    .select("id, nome, telefone, endereco")
    .single();
  if (error || !data) return { ok: false, erro: "Não foi possível cadastrar o cliente." };
  return { ok: true, cliente: data };
}
