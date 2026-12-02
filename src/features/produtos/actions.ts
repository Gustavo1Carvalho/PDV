"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { exigirLoja, temPapel } from "@/lib/auth";
import { mensagemDoBanco } from "@/lib/erros";
import { createClient } from "@/lib/supabase/server";

export type Resultado<T = undefined> = { ok: true; dados: T; mensagem?: string } | { ok: false; erro: string };

const falha = (erro: string): { ok: false; erro: string } => ({ ok: false, erro });
const qtd = (milesimos: number) => milesimos / 1000;
const texto = (max: number) => z.string().trim().max(max).optional().nullable();

// ── Produto ──────────────────────────────────────────────────────────────────
const produtoSchema = z.object({
  id: z.uuid().optional(),
  nome: z.string().trim().min(1, "Informe o nome do produto.").max(120, "Nome muito longo (até 120 letras)."),
  categoriaId: z.uuid().nullable(),
  codigoBarras: z.string().trim().max(40).nullable(),
  codigoBalanca: z.string().trim().max(6).nullable(),
  unidade: z.enum(["UN", "KG", "L"]),
  preco: z.number().int().min(0),
  custo: z.number().int().min(0).nullable(),
  estoqueMinimo: z.number().int().min(0),
  controlaEstoque: z.boolean(),
  unidadesCaixa: z.number().int().nullable(),
  precoCaixa: z.number().int().min(0).nullable(),
  ativo: z.boolean(),
});
export type ProdutoInput = z.input<typeof produtoSchema>;

export async function salvarProduto(dados: ProdutoInput): Promise<Resultado<{ id: string }>> {
  const { loja } = await exigirLoja();
  const p = produtoSchema.safeParse(dados);
  if (!p.success) return falha(p.error.issues[0].message);
  const d = p.data;

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("salvar_produto", {
    p: {
      loja_id: loja.id,
      ...(d.id ? { id: d.id } : {}),
      nome: d.nome,
      categoria_id: d.categoriaId,
      codigo_barras: d.codigoBarras || null,
      codigo_balanca: d.codigoBalanca || null,
      unidade: d.unidade,
      preco_centavos: d.preco,
      ...(d.custo !== null ? { custo_centavos: d.custo } : {}),
      estoque_minimo: qtd(d.estoqueMinimo),
      controla_estoque: d.controlaEstoque,
      unidades_caixa: d.unidadesCaixa,
      preco_caixa_centavos: d.precoCaixa,
      ativo: d.ativo,
    },
  });
  if (error || !id) return falha(mensagemDoBanco(error));
  refresh();
  return { ok: true, dados: { id }, mensagem: d.id ? "Produto atualizado." : "Produto cadastrado." };
}

// ── Estoque ──────────────────────────────────────────────────────────────────
const movimentoSchema = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("entrada"),
    produtoId: z.uuid(),
    quantidade: z.number().int().positive("Informe a quantidade que chegou."),
    custoTotal: z.number().int().min(0).nullable(),
    fornecedor: texto(120),
    documento: texto(60),
  }),
  z.object({ tipo: z.literal("contagem"), produtoId: z.uuid(), quantidade: z.number().int().min(0), motivo: texto(200) }),
  z.object({
    tipo: z.literal("ajuste"),
    produtoId: z.uuid(),
    quantidade: z.number().int().refine((n) => n !== 0, "Informe a quantidade."),
    motivo: z.string().trim().min(1, "Informe o motivo do ajuste.").max(200),
  }),
]);
export type MovimentoInput = z.input<typeof movimentoSchema>;

export async function movimentarEstoque(dados: MovimentoInput): Promise<Resultado> {
  await exigirLoja();
  const p = movimentoSchema.safeParse(dados);
  if (!p.success) return falha(p.error.issues[0].message);
  const d = p.data;
  const supabase = await createClient();

  const { error } =
    d.tipo === "entrada"
      ? await supabase.rpc("entrada_estoque", {
          p_produto: d.produtoId,
          p_quantidade: qtd(d.quantidade),
          p_custo_total_centavos: d.custoTotal ?? undefined,
          p_fornecedor: d.fornecedor || undefined,
          p_documento: d.documento || undefined,
        })
      : d.tipo === "contagem"
        ? await supabase.rpc("contar_estoque", { p_produto: d.produtoId, p_quantidade: qtd(d.quantidade), p_motivo: d.motivo || undefined })
        : await supabase.rpc("ajustar_estoque", { p_produto: d.produtoId, p_quantidade: qtd(d.quantidade), p_motivo: d.motivo });
  if (error) return falha(mensagemDoBanco(error));

  refresh();
  const mensagem = { entrada: "Entrada registrada.", contagem: "Contagem registrada.", ajuste: "Ajuste registrado." }[d.tipo];
  return { ok: true, dados: undefined, mensagem };
}

export type ItemHistorico = {
  em: string;
  tipo: "entrada" | "contagem" | "ajuste" | "descarga" | "medicao" | "venda";
  quantidade: number;
  saldo: number | null;
  custo_unitario: number | null;
  custo_medio: number | null;
  motivo: string | null;
  fornecedor: string | null;
  documento: string | null;
  tanque: string | null;
  usuario: string | null;
  venda_numero: number | null;
};

export async function historicoEstoque(produtoId: string): Promise<Resultado<ItemHistorico[]>> {
  await exigirLoja();
  if (!z.uuid().safeParse(produtoId).success) return falha("Produto inválido.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("historico_estoque", { p_produto: produtoId, p_limite: 80 });
  if (error) return falha(mensagemDoBanco(error));
  return { ok: true, dados: (data ?? []) as unknown as ItemHistorico[] };
}

// ── Categorias ───────────────────────────────────────────────────────────────
const nomeCategoria = z.string().trim().min(1, "Informe o nome da categoria.").max(40, "Nome muito longo (até 40 letras).");

async function exigirGerenteDaLoja() {
  const ctx = await exigirLoja();
  if (!temPapel(ctx.loja.papel, "gerente")) throw new Error("Só gerente ou dono altera categorias.");
  return ctx;
}

export async function salvarCategoria(id: string | null, nome: string): Promise<Resultado> {
  let loja;
  try {
    ({ loja } = await exigirGerenteDaLoja());
  } catch (e) {
    return falha((e as Error).message);
  }
  const n = nomeCategoria.safeParse(nome);
  if (!n.success) return falha(n.error.issues[0].message);
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("categorias").update({ nome: n.data }).eq("id", id).eq("loja_id", loja.id)
    : await supabase.from("categorias").insert({ loja_id: loja.id, nome: n.data, ordem: 99 });
  if (error?.code === "23505") return falha("Já existe uma categoria com esse nome.");
  if (error) return falha(mensagemDoBanco(error));
  refresh();
  return { ok: true, dados: undefined, mensagem: id ? "Categoria renomeada." : "Categoria criada." };
}

/** Exclui a categoria; os produtos dela ficam "Sem categoria". */
export async function excluirCategoria(id: string): Promise<Resultado> {
  let loja;
  try {
    ({ loja } = await exigirGerenteDaLoja());
  } catch (e) {
    return falha((e as Error).message);
  }
  const supabase = await createClient();
  const { error } = await supabase.from("categorias").delete().eq("id", id).eq("loja_id", loja.id);
  if (error) return falha(mensagemDoBanco(error));
  refresh();
  return { ok: true, dados: undefined, mensagem: "Categoria excluída." };
}

// ── Posto: tanques ───────────────────────────────────────────────────────────
const tanqueSchema = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("descarga"),
    tanqueId: z.uuid(),
    litros: z.number().int().positive("Informe os litros descarregados."),
    custoTotal: z.number().int().min(0).nullable(),
    fornecedor: texto(120),
    documento: texto(60),
  }),
  z.object({ tipo: z.literal("medicao"), tanqueId: z.uuid(), litros: z.number().int().min(0), motivo: texto(200) }),
]);
export type TanqueInput = z.input<typeof tanqueSchema>;

export async function movimentarTanque(dados: TanqueInput): Promise<Resultado<{ diferenca?: number }>> {
  await exigirLoja();
  const p = tanqueSchema.safeParse(dados);
  if (!p.success) return falha(p.error.issues[0].message);
  const d = p.data;
  const supabase = await createClient();
  if (d.tipo === "descarga") {
    const { error } = await supabase.rpc("descarregar_tanque", {
      p_tanque: d.tanqueId,
      p_litros: qtd(d.litros),
      p_custo_total_centavos: d.custoTotal ?? undefined,
      p_fornecedor: d.fornecedor || undefined,
      p_documento: d.documento || undefined,
    });
    if (error) return falha(mensagemDoBanco(error));
    refresh();
    return { ok: true, dados: {}, mensagem: "Descarga registrada." };
  }
  const { data, error } = await supabase.rpc("medir_tanque", { p_tanque: d.tanqueId, p_litros: qtd(d.litros), p_motivo: d.motivo || undefined });
  if (error) return falha(mensagemDoBanco(error));
  refresh();
  const r = data as { diferenca: number; estava_contado: boolean };
  return { ok: true, dados: { diferenca: r.estava_contado ? Math.round(Number(r.diferenca) * 1000) : undefined }, mensagem: "Medição registrada." };
}

// ── Importação ───────────────────────────────────────────────────────────────
const linhaImportacao = z.object({
  linha: z.number().int(),
  nome: z.string().trim().min(1).max(120),
  categoria: z.string().trim().max(40).nullable(),
  codigo_barras: z.string().trim().max(40).nullable(),
  unidade: z.enum(["UN", "KG"]).nullable(),
  preco_centavos: z.number().int().min(0),
  custo_centavos: z.number().int().min(0).nullable(),
  estoque: z.number().min(0).nullable(),
  estoque_minimo: z.number().min(0).nullable(),
  unidades_caixa: z.number().int().nullable(),
  preco_caixa_centavos: z.number().int().min(0).nullable(),
  codigo_balanca: z.string().trim().max(6).nullable(),
});
export type LinhaImportacao = z.input<typeof linhaImportacao>;

export async function importarProdutos(linhas: LinhaImportacao[]): Promise<Resultado<{ criados: number; atualizados: number; contados: number }>> {
  const { loja } = await exigirLoja();
  const p = z.array(linhaImportacao).min(1, "A planilha está vazia.").max(2000, "Importe até 2.000 produtos por vez.").safeParse(linhas);
  if (!p.success) return falha(p.error.issues[0].message);
  // Campos vazios não vão: assim não apagam o que já existe.
  const limpas = p.data.map((l) => Object.fromEntries(Object.entries(l).filter(([, v]) => v !== null && v !== "")));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("importar_produtos", { p_loja: loja.id, p_linhas: limpas });
  if (error) return falha(mensagemDoBanco(error));
  refresh();
  return { ok: true, dados: data as { criados: number; atualizados: number; contados: number } };
}

// ── Configuração da etiqueta de balança ──────────────────────────────────────
const balancaSchema = z
  .object({
    prefixo: z.string().regex(/^\d$/, "O prefixo é um dígito (normalmente 2)."),
    digitosCodigo: z.number().int().min(4).max(6),
    tipo: z.enum(["preco", "peso"]),
    digitosValor: z.number().int().refine((n) => n === 5 || n === 6, "O valor tem 5 ou 6 dígitos."),
  })
  .refine((c) => c.digitosCodigo + c.digitosValor <= 11, "Código e valor não cabem juntos na etiqueta.");

export async function salvarBalanca(cfg: z.input<typeof balancaSchema>): Promise<Resultado> {
  const { loja } = await exigirLoja();
  if (loja.papel !== "dono") return falha("Só o dono altera a configuração da balança.");
  const p = balancaSchema.safeParse(cfg);
  if (!p.success) return falha(p.error.issues[0].message);
  const supabase = await createClient();
  const { error } = await supabase
    .from("lojas")
    .update({ balanca_prefixo: p.data.prefixo, balanca_digitos_codigo: p.data.digitosCodigo, balanca_tipo: p.data.tipo, balanca_digitos_valor: p.data.digitosValor })
    .eq("id", loja.id);
  if (error) return falha(mensagemDoBanco(error));
  refresh();
  return { ok: true, dados: undefined, mensagem: "Configuração da balança salva." };
}
