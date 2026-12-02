import "server-only";
import { nomeProprio } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { CupomDados } from "./cupom";
import type { BicoVenda, Categoria, Funcionario, ProdutoVenda } from "./tipos";

const mil = (n: number | string | null | undefined) => Math.round(Number(n ?? 0) * 1000);

function agruparCodigos(linhas: { produto_id: string; codigo: string }[]) {
  const por = new Map<string, string[]>();
  for (const c of linhas) por.set(c.produto_id, [...(por.get(c.produto_id) ?? []), c.codigo]);
  return por;
}

/** Tudo que a tela de venda precisa, de uma vez. */
export async function getCatalogoVenda(lojaId: string) {
  const supabase = await createClient();
  const [produtos, codigos, categorias, bicos, funcionarios, loja] = await Promise.all([
    supabase
      .from("produtos")
      .select("id, nome, codigo_balanca, unidade, preco_centavos, estoque, estoque_minimo, estoque_contado_em, controla_estoque, combustivel, unidades_caixa, preco_caixa_centavos, categoria_id")
      .eq("loja_id", lojaId)
      .eq("ativo", true)
      .order("nome"),
    supabase.from("produto_codigos").select("produto_id, codigo").eq("loja_id", lojaId).is("removido_em", null).order("criado_em"),
    supabase.from("categorias").select("id, nome").eq("loja_id", lojaId).order("ordem").order("nome"),
    supabase
      .from("bicos")
      .select("id, numero, tanques(produto_id, estoque_litros, capacidade_litros, estoque_contado_em)")
      .eq("loja_id", lojaId)
      .eq("ativo", true)
      .order("numero"),
    supabase.from("funcionarios").select("id, nome, funcao").eq("loja_id", lojaId).eq("ativo", true).order("nome"),
    supabase
      .from("lojas")
      .select("venda_sem_estoque, desconto_max_operador, balanca_prefixo, balanca_digitos_codigo, balanca_tipo, balanca_digitos_valor")
      .eq("id", lojaId)
      .single(),
  ]);
  const erro = produtos.error ?? codigos.error ?? categorias.error ?? bicos.error ?? funcionarios.error ?? loja.error;
  if (erro) throw new Error(`Não foi possível carregar a tela de venda: ${erro.message}`);

  const codigosPor = agruparCodigos(codigos.data ?? []);
  return {
    produtos: (produtos.data ?? []).map(
      (p): ProdutoVenda => ({
        id: p.id,
        nome: p.nome,
        codigos: codigosPor.get(p.id) ?? [],
        codigoBalanca: p.codigo_balanca,
        unidade: p.unidade,
        preco: p.preco_centavos,
        estoque: mil(p.estoque),
        estoqueMinimo: mil(p.estoque_minimo),
        controlaEstoque: p.controla_estoque,
        estoqueContado: p.estoque_contado_em !== null,
        combustivel: p.combustivel,
        unidadesCaixa: p.unidades_caixa,
        precoCaixa: p.preco_caixa_centavos,
        categoriaId: p.categoria_id,
      }),
    ),
    categorias: (categorias.data ?? []) as Categoria[],
    bicos: (bicos.data ?? []).flatMap((b): BicoVenda[] =>
      b.tanques
        ? [{ id: b.id, numero: b.numero, produtoId: b.tanques.produto_id, tanqueEstoque: mil(b.tanques.estoque_litros), tanqueCapacidade: mil(b.tanques.capacidade_litros), tanqueMedido: b.tanques.estoque_contado_em !== null }]
        : [],
    ),
    funcionarios: (funcionarios.data ?? []) as Funcionario[],
    vendaSemEstoque: loja.data!.venda_sem_estoque,
    descontoMaxOperador: Number(loja.data!.desconto_max_operador),
    balanca: {
      prefixo: loja.data!.balanca_prefixo,
      digitosCodigo: loja.data!.balanca_digitos_codigo,
      tipo: loja.data!.balanca_tipo as "preco" | "peso",
      digitosValor: loja.data!.balanca_digitos_valor,
    },
  };
}

/** Dados do cupom não fiscal de uma venda (respeita o RLS). */
export async function getCupom(vendaId: string, rotuloFuncionario: string): Promise<CupomDados> {
  const supabase = await createClient();
  const { data: v, error } = await supabase
    .from("vendas")
    .select("loja_id, numero, created_at, subtotal_centavos, desconto_centavos, taxa_entrega_centavos, total_centavos, endereco_entrega, operador_id, funcionario_id, cliente_id")
    .eq("id", vendaId)
    .single();
  if (error || !v) throw new Error(`Venda não encontrada: ${error?.message}`);

  const [itens, pagamentos, loja, operador, funcionario, cliente, bicos] = await Promise.all([
    supabase.from("venda_itens").select("nome, quantidade, unidade, modo, unidades_caixa, preco_unitario_centavos, total_centavos, combustivel, bico_id").eq("venda_id", vendaId).order("id"),
    supabase.from("venda_pagamentos").select("forma, valor_centavos, recebido_centavos, troco_centavos").eq("venda_id", vendaId),
    supabase.from("lojas").select("nome, cnpj, telefone").eq("id", v.loja_id).single(),
    supabase.from("perfis").select("nome").eq("id", v.operador_id).maybeSingle(),
    v.funcionario_id ? supabase.from("funcionarios").select("nome").eq("id", v.funcionario_id).maybeSingle() : Promise.resolve({ data: null }),
    v.cliente_id ? supabase.from("clientes").select("nome").eq("id", v.cliente_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("bicos").select("id, numero").eq("loja_id", v.loja_id),
  ]);
  const bicoNumero = new Map((bicos.data ?? []).map((b) => [b.id, b.numero]));

  return {
    loja: { nome: loja.data?.nome ?? "", cnpj: loja.data?.cnpj ?? null, telefone: loja.data?.telefone ?? null },
    numero: v.numero,
    emitidoEm: v.created_at,
    operador: operador.data?.nome ? nomeProprio(operador.data.nome) : "—",
    funcionario: funcionario.data ? { rotulo: rotuloFuncionario, nome: funcionario.data.nome } : null,
    cliente: cliente.data?.nome ?? null,
    enderecoEntrega: v.endereco_entrega,
    itens: (itens.data ?? []).map((i) => ({
      nome: i.nome,
      quantidade: mil(i.quantidade),
      unidade: i.modo === "CX" ? "CX" : i.unidade,
      preco: i.preco_unitario_centavos,
      total: i.total_centavos,
      detalhe: i.combustivel && i.bico_id ? `Bico ${bicoNumero.get(i.bico_id) ?? "?"}` : i.modo === "CX" ? `Caixa com ${i.unidades_caixa} un` : null,
    })),
    subtotal: v.subtotal_centavos,
    desconto: v.desconto_centavos,
    taxaEntrega: v.taxa_entrega_centavos,
    total: v.total_centavos,
    pagamentos: (pagamentos.data ?? []).map((p) => ({ forma: p.forma, valor: p.valor_centavos, recebido: p.recebido_centavos, troco: p.troco_centavos })),
  };
}
