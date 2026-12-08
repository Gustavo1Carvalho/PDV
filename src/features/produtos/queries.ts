import "server-only";
import { nomeProprio } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

const mil = (n: number | string | null | undefined) => Math.round(Number(n ?? 0) * 1000);

export type ProdutoGestao = {
  id: string;
  nome: string;
  categoriaId: string | null;
  categoria: string | null;
  /** códigos de barras ativos, do mais antigo para o mais novo */
  codigos: CodigoProduto[];
  codigoBalanca: string | null;
  unidade: "UN" | "KG" | "L";
  preco: number;
  /** null para quem não vê custo (operador) */
  custo: number | null;
  /** milésimos */
  estoque: number;
  estoqueMinimo: number;
  estoqueContado: boolean;
  controlaEstoque: boolean;
  combustivel: boolean;
  unidadesCaixa: number | null;
  precoCaixa: number | null;
  ativo: boolean;
  /** do catálogo de exemplo (etiqueta "exemplo") */
  exemplo: boolean;
};

export type CodigoProduto = { id: string; codigo: string; criadoEm: string; criadoPor: string | null };

export type CategoriaGestao = { id: string; nome: string; ordem: number; produtos: number };

export type TanqueGestao = {
  id: string;
  nome: string;
  produtoId: string;
  produto: string;
  capacidade: number; // milésimos de litro
  estoque: number;
  medido: boolean;
  bicos: number[];
};

/** Catálogo completo para a gestão (inclui inativos). Custo só para gerente/dono. */
export async function getGestaoProdutos(lojaId: string, veCusto: boolean) {
  const supabase = await createClient();
  const [produtos, codigos, categorias, custos, tanques, loja] = await Promise.all([
    supabase
      .from("produtos")
      .select("id, nome, categoria_id, codigo_balanca, unidade, preco_centavos, estoque, estoque_minimo, estoque_contado_em, controla_estoque, combustivel, unidades_caixa, preco_caixa_centavos, ativo, exemplo")
      .eq("loja_id", lojaId)
      .order("nome"),
    supabase
      .from("produto_codigos")
      .select("id, produto_id, codigo, criado_em, criado_por")
      .eq("loja_id", lojaId)
      .is("removido_em", null)
      .order("criado_em"),
    supabase.from("categorias").select("id, nome, ordem").eq("loja_id", lojaId).order("ordem").order("nome"),
    veCusto
      ? supabase.from("produto_custos").select("produto_id, custo_centavos").eq("loja_id", lojaId)
      : Promise.resolve({ data: [] as { produto_id: string; custo_centavos: number }[], error: null }),
    supabase
      .from("tanques")
      .select("id, nome, produto_id, capacidade_litros, estoque_litros, estoque_contado_em, produtos(nome), bicos(numero)")
      .eq("loja_id", lojaId)
      .order("nome"),
    supabase.from("lojas").select("balanca_prefixo, balanca_digitos_codigo, balanca_tipo, balanca_digitos_valor").eq("id", lojaId).single(),
  ]);
  const erro = produtos.error ?? codigos.error ?? categorias.error ?? tanques.error ?? loja.error;
  if (erro) throw new Error(`Não foi possível carregar os produtos: ${erro.message}`);

  // nomes de quem acrescentou cada código
  const ids = [...new Set((codigos.data ?? []).map((c) => c.criado_por).filter((x): x is string => !!x))];
  const { data: perfis } = ids.length ? await supabase.from("perfis").select("id, nome").in("id", ids) : { data: [] };
  const nomePor = new Map((perfis ?? []).map((x) => [x.id, x.nome ? nomeProprio(x.nome) : null]));
  const codigosPor = new Map<string, CodigoProduto[]>();
  for (const c of codigos.data ?? []) {
    const item = { id: c.id, codigo: c.codigo, criadoEm: c.criado_em, criadoPor: c.criado_por ? (nomePor.get(c.criado_por) ?? null) : null };
    codigosPor.set(c.produto_id, [...(codigosPor.get(c.produto_id) ?? []), item]);
  }

  const custoPor = new Map((custos.data ?? []).map((c) => [c.produto_id, c.custo_centavos]));
  const nomeCat = new Map((categorias.data ?? []).map((c) => [c.id, c.nome]));
  const lista: ProdutoGestao[] = (produtos.data ?? []).map((p) => ({
    id: p.id,
    nome: p.nome,
    categoriaId: p.categoria_id,
    categoria: p.categoria_id ? (nomeCat.get(p.categoria_id) ?? null) : null,
    codigos: codigosPor.get(p.id) ?? [],
    codigoBalanca: p.codigo_balanca,
    unidade: p.unidade,
    preco: p.preco_centavos,
    custo: veCusto ? (custoPor.get(p.id) ?? 0) : null,
    estoque: mil(p.estoque),
    estoqueMinimo: mil(p.estoque_minimo),
    estoqueContado: p.estoque_contado_em !== null,
    controlaEstoque: p.controla_estoque,
    combustivel: p.combustivel,
    unidadesCaixa: p.unidades_caixa,
    precoCaixa: p.preco_caixa_centavos,
    ativo: p.ativo,
    exemplo: p.exemplo,
  }));

  return {
    produtos: lista,
    categorias: (categorias.data ?? []).map((c) => ({ ...c, produtos: lista.filter((p) => p.categoriaId === c.id).length })) as CategoriaGestao[],
    // na ordem dos bicos (bico 1 primeiro), como na pista
    tanques: (tanques.data ?? [])
      .map(
        (t): TanqueGestao => ({
          id: t.id,
          nome: t.nome,
          produtoId: t.produto_id,
          produto: t.produtos?.nome ?? "",
          capacidade: mil(t.capacidade_litros),
          estoque: mil(t.estoque_litros),
          medido: t.estoque_contado_em !== null,
          bicos: (t.bicos ?? []).map((x) => x.numero).sort((x, y) => x - y),
        }),
      )
      .sort((x, y) => (x.bicos[0] ?? 99) - (y.bicos[0] ?? 99)),
    balanca: {
      prefixo: loja.data!.balanca_prefixo,
      digitosCodigo: loja.data!.balanca_digitos_codigo,
      tipo: loja.data!.balanca_tipo as "preco" | "peso",
      digitosValor: loja.data!.balanca_digitos_valor,
    },
  };
}
