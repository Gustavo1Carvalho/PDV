"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirLoja, temPapel } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ProdutoVenda } from "./tipos";

/**
 * Cadastro de código de barras durante a venda (leitor leu um código novo).
 * Só dono e gerente: o RLS do banco também garante isso.
 */
type Resultado = { ok: true; produto: ProdutoVenda } | { ok: false; erro: string };

const codigoSchema = z.string().trim().regex(/^[0-9A-Za-z.-]{1,40}$/, "Código de barras inválido.");

const COLUNAS = "id, nome, codigo_barras, unidade, preco_centavos, estoque, estoque_minimo, estoque_contado_em, controla_estoque, combustivel, unidades_caixa, preco_caixa_centavos, categoria_id";

type Linha = {
  id: string;
  nome: string;
  codigo_barras: string | null;
  unidade: "UN" | "KG" | "L";
  preco_centavos: number;
  estoque: number;
  estoque_minimo: number;
  estoque_contado_em: string | null;
  controla_estoque: boolean;
  combustivel: boolean;
  unidades_caixa: number | null;
  preco_caixa_centavos: number | null;
  categoria_id: string | null;
};

const paraVenda = (p: Linha): ProdutoVenda => ({
  id: p.id,
  nome: p.nome,
  codigoBarras: p.codigo_barras,
  unidade: p.unidade,
  preco: p.preco_centavos,
  estoque: Math.round(Number(p.estoque) * 1000),
  estoqueMinimo: Math.round(Number(p.estoque_minimo) * 1000),
  controlaEstoque: p.controla_estoque,
  estoqueContado: p.estoque_contado_em !== null,
  combustivel: p.combustivel,
  unidadesCaixa: p.unidades_caixa,
  precoCaixa: p.preco_caixa_centavos,
  categoriaId: p.categoria_id,
});

async function exigirGerente() {
  const ctx = await exigirLoja();
  if (!temPapel(ctx.loja.papel, "gerente")) throw new Error("sem-permissao");
  return ctx;
}

const MSG_PERMISSAO = "Só gerente ou dono pode cadastrar códigos de barras.";
const MSG_DUPLICADO = "Este código já está em outro produto da loja.";

export async function vincularCodigo(produtoId: string, codigo: string): Promise<Resultado> {
  let loja;
  try {
    ({ loja } = await exigirGerente());
  } catch {
    return { ok: false, erro: MSG_PERMISSAO };
  }
  const c = codigoSchema.safeParse(codigo);
  if (!c.success) return { ok: false, erro: c.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("produtos")
    .update({ codigo_barras: c.data })
    .eq("id", produtoId)
    .eq("loja_id", loja.id)
    .select(COLUNAS)
    .single();
  if (error?.code === "23505") return { ok: false, erro: MSG_DUPLICADO };
  if (error || !data) return { ok: false, erro: "Não foi possível vincular o código." };

  refresh();
  return { ok: true, produto: paraVenda(data as Linha) };
}

const rapidoSchema = z.object({
  codigo: codigoSchema,
  nome: z.string().trim().min(2, "Informe o nome do produto.").max(120, "Nome muito longo."),
  preco: z.number().int().positive("Informe o preço de venda."),
  unidade: z.enum(["UN", "KG"]),
  categoriaId: z.uuid().nullable(),
});

export async function cadastrarProdutoRapido(dados: z.input<typeof rapidoSchema>): Promise<Resultado> {
  let loja;
  try {
    ({ loja } = await exigirGerente());
  } catch {
    return { ok: false, erro: MSG_PERMISSAO };
  }
  const parsed = rapidoSchema.safeParse(dados);
  if (!parsed.success) return { ok: false, erro: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("produtos")
    .insert({
      loja_id: loja.id,
      nome: parsed.data.nome,
      codigo_barras: parsed.data.codigo,
      preco_centavos: parsed.data.preco,
      unidade: parsed.data.unidade,
      categoria_id: parsed.data.categoriaId,
    })
    .select(COLUNAS)
    .single();
  if (error?.code === "23505") return { ok: false, erro: MSG_DUPLICADO };
  if (error || !data) return { ok: false, erro: "Não foi possível cadastrar o produto." };

  // Custo ainda desconhecido: fica zerado até a pessoa completar o cadastro (Fase 3).
  await supabase.from("produto_custos").insert({ produto_id: data.id, loja_id: loja.id, custo_centavos: 0 });

  refresh();
  return { ok: true, produto: paraVenda(data as Linha) };
}
