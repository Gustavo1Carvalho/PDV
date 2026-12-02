"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirLoja, temPapel } from "@/lib/auth";
import { mensagemDoBanco } from "@/lib/erros";
import { createClient } from "@/lib/supabase/server";
import type { ProdutoVenda } from "./tipos";

/**
 * Código de barras novo durante a venda: vincular a um produto existente
 * (qualquer papel) ou cadastrar produto rápido (gerente/dono).
 */
type Resultado = { ok: true; produto: ProdutoVenda } | { ok: false; erro: string };

const codigoSchema = z.string().trim().regex(/^[0-9A-Za-z.-]{1,40}$/, "Código de barras inválido.");

const COLUNAS = "id, nome, codigo_barras, codigo_balanca, unidade, preco_centavos, estoque, estoque_minimo, estoque_contado_em, controla_estoque, combustivel, unidades_caixa, preco_caixa_centavos, categoria_id";

type Linha = {
  id: string;
  nome: string;
  codigo_barras: string | null;
  codigo_balanca: string | null;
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
  codigoBalanca: p.codigo_balanca,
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

async function produtoParaVenda(id: string, lojaId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("produtos").select(COLUNAS).eq("id", id).eq("loja_id", lojaId).single();
  return data ? paraVenda(data as Linha) : null;
}

/**
 * Vincula o código lido a um produto existente. Qualquer papel pode (o banco
 * registra quem e quando); operador só vincula em produto que ainda não tem código.
 */
export async function vincularCodigo(produtoId: string, codigo: string): Promise<Resultado> {
  const { loja } = await exigirLoja();
  const c = codigoSchema.safeParse(codigo);
  if (!c.success) return { ok: false, erro: c.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("vincular_codigo", { p_produto: produtoId, p_codigo: c.data });
  if (error) return { ok: false, erro: mensagemDoBanco(error) };

  const produto = await produtoParaVenda(produtoId, loja.id);
  if (!produto) return { ok: false, erro: "Não foi possível vincular o código." };
  refresh();
  return { ok: true, produto };
}

const rapidoSchema = z.object({
  codigo: codigoSchema,
  nome: z.string().trim().min(2, "Informe o nome do produto.").max(120, "Nome muito longo."),
  preco: z.number().int().positive("Informe o preço de venda."),
  unidade: z.enum(["UN", "KG"]),
  categoriaId: z.uuid().nullable(),
});

/** Cadastro rápido na hora da venda (gerente/dono). Custo e estoque ficam para depois. */
export async function cadastrarProdutoRapido(dados: z.input<typeof rapidoSchema>): Promise<Resultado> {
  let loja;
  try {
    ({ loja } = await exigirGerente());
  } catch {
    return { ok: false, erro: "Só gerente ou dono pode cadastrar produtos." };
  }
  const parsed = rapidoSchema.safeParse(dados);
  if (!parsed.success) return { ok: false, erro: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("salvar_produto", {
    p: {
      loja_id: loja.id,
      nome: parsed.data.nome,
      codigo_barras: parsed.data.codigo,
      preco_centavos: parsed.data.preco,
      unidade: parsed.data.unidade,
      categoria_id: parsed.data.categoriaId,
    },
  });
  if (error || !id) return { ok: false, erro: mensagemDoBanco(error) };

  const produto = await produtoParaVenda(id, loja.id);
  if (!produto) return { ok: false, erro: "Não foi possível cadastrar o produto." };
  refresh();
  return { ok: true, produto };
}
