/**
 * Regras do carrinho (puras, testadas). O banco recalcula tudo em
 * finalizar_venda(); aqui é para a tela mostrar o mesmo valor antes de enviar.
 */
import { totalItem, type Centavos } from "@/lib/money";
import { isFracionavel, MIL } from "@/lib/quantity";
import type { FormaPagamento } from "@/lib/pagamentos";
import { novoUuid } from "@/lib/uuid";
import type { Papel, ProdutoVenda } from "./tipos";

export type Linha = {
  uid: string;
  produtoId: string;
  nome: string;
  unidade: "UN" | "KG" | "L";
  preco: Centavos;
  unidadesCaixa: number | null;
  precoCaixa: Centavos | null;
  modo: "UN" | "CX";
  /** milésimos, na unidade do modo (CX: caixas) */
  quantidade: number;
  /** posto: abastecimento */
  combustivel?: { bicoId: string; bicoNumero: number; valorCentavos?: Centavos };
  /** etiqueta de balança: o banco lê o código de novo; com preço, vale o total impresso */
  etiqueta?: { codigo: string; totalFixo?: Centavos };
};

export type Pagamento = { forma: FormaPagamento; valor: Centavos; recebido?: Centavos };

export type EstadoVenda = {
  /** chave única da venda (idempotência). Nasce no 1º item, morre no sucesso. */
  chave: string | null;
  linhas: Linha[];
  desconto: Centavos;
  funcionarioId: string | null;
  cliente: { id: string; nome: string; endereco: string | null } | null;
  entrega: { ativa: boolean; taxa: Centavos; endereco: string };
};

export const VENDA_VAZIA: EstadoVenda = {
  chave: null,
  linhas: [],
  desconto: 0,
  funcionarioId: null,
  cliente: null,
  entrega: { ativa: false, taxa: 0, endereco: "" },
};

const novaChave = () => novoUuid();

export function precoLinha(l: Linha): Centavos {
  return l.modo === "CX" && l.precoCaixa !== null ? l.precoCaixa : l.preco;
}

export function totalLinha(l: Linha): Centavos {
  if (l.combustivel?.valorCentavos !== undefined) return l.combustivel.valorCentavos;
  if (l.etiqueta?.totalFixo !== undefined) return l.etiqueta.totalFixo;
  return totalItem(precoLinha(l), l.quantidade);
}

/** Litros de um abastecimento por valor (trunca no mililitro, igual ao banco). */
export function litrosDoValor(valor: Centavos, precoLitro: Centavos): number {
  return Math.floor((valor * MIL) / precoLitro);
}

export function quantidadeExibida(l: Linha): number {
  if (l.combustivel?.valorCentavos !== undefined) return litrosDoValor(l.combustivel.valorCentavos, l.preco);
  return l.quantidade;
}

export function subtotal(linhas: Linha[]): Centavos {
  return linhas.reduce((s, l) => s + totalLinha(l), 0);
}

export function totais(v: EstadoVenda) {
  const sub = subtotal(v.linhas);
  const taxa = v.entrega.ativa ? v.entrega.taxa : 0;
  const desconto = Math.min(v.desconto, sub);
  return { subtotal: sub, desconto, taxa, total: sub - desconto + taxa };
}

/** Maior desconto permitido ao papel (operador: % configurado; gerente/dono: tudo). */
export function limiteDesconto(sub: Centavos, papel: Papel, maxOperador: number): Centavos {
  return papel === "operador" ? Math.floor(sub * maxOperador) : sub;
}

function comChave(v: EstadoVenda): EstadoVenda {
  return v.chave ? v : { ...v, chave: novaChave() };
}

/** Adiciona produto (não combustível). Junta com a linha existente do mesmo produto em UN. */
export function adicionarProduto(v: EstadoVenda, p: ProdutoVenda, quantidade = MIL): EstadoVenda {
  const existente = !isFracionavel(p.unidade) ? v.linhas.find((l) => l.produtoId === p.id && l.modo === "UN" && !l.combustivel) : undefined;
  if (existente) {
    return comChave({
      ...v,
      linhas: v.linhas.map((l) => (l === existente ? { ...l, quantidade: l.quantidade + quantidade } : l)),
    });
  }
  const linha: Linha = {
    uid: novaChave(),
    produtoId: p.id,
    nome: p.nome,
    unidade: p.unidade,
    preco: p.preco,
    unidadesCaixa: p.unidadesCaixa,
    precoCaixa: p.precoCaixa,
    modo: "UN",
    quantidade,
  };
  return comChave({ ...v, linhas: [linha, ...v.linhas] });
}

/** Distribuidora: soma 1 caixa (junta com a linha de caixa do mesmo produto). */
export function adicionarCaixa(v: EstadoVenda, p: ProdutoVenda): EstadoVenda {
  if (!p.unidadesCaixa || p.precoCaixa === null) return adicionarProduto(v, p);
  const existente = v.linhas.find((l) => l.produtoId === p.id && l.modo === "CX");
  if (existente) {
    return comChave({ ...v, linhas: v.linhas.map((l) => (l === existente ? { ...l, quantidade: l.quantidade + MIL } : l)) });
  }
  const linha: Linha = {
    uid: novaChave(),
    produtoId: p.id,
    nome: p.nome,
    unidade: p.unidade,
    preco: p.preco,
    unidadesCaixa: p.unidadesCaixa,
    precoCaixa: p.precoCaixa,
    modo: "CX",
    quantidade: MIL,
  };
  return comChave({ ...v, linhas: [linha, ...v.linhas] });
}

/** Quanto a caixa sai mais barata que as unidades avulsas (0 se não sai). */
export function economiaCaixa(unidadesCaixa: number | null, preco: Centavos, precoCaixa: Centavos | null): Centavos {
  if (!unidadesCaixa || precoCaixa === null) return 0;
  return Math.max(0, unidadesCaixa * preco - precoCaixa);
}

/** Produto pesado com etiqueta da balança: uma linha por etiqueta, sem juntar. */
export function adicionarEtiqueta(v: EstadoVenda, p: ProdutoVenda, codigo: string, item: { quantidade: number; totalFixo?: Centavos }): EstadoVenda {
  const linha: Linha = {
    uid: novaChave(),
    produtoId: p.id,
    nome: p.nome,
    unidade: p.unidade,
    preco: p.preco,
    unidadesCaixa: null,
    precoCaixa: null,
    modo: "UN",
    quantidade: item.quantidade,
    etiqueta: { codigo, totalFixo: item.totalFixo },
  };
  return comChave({ ...v, linhas: [linha, ...v.linhas] });
}

/** Posto: abastecimento por valor (R$) ou por litros (milésimos). */
export function adicionarAbastecimento(
  v: EstadoVenda,
  p: ProdutoVenda,
  bico: { id: string; numero: number },
  medida: { valorCentavos: Centavos } | { litros: number },
): EstadoVenda {
  const linha: Linha = {
    uid: novaChave(),
    produtoId: p.id,
    nome: p.nome,
    unidade: "L",
    preco: p.preco,
    unidadesCaixa: null,
    precoCaixa: null,
    modo: "UN",
    quantidade: "litros" in medida ? medida.litros : litrosDoValor(medida.valorCentavos, p.preco),
    combustivel: { bicoId: bico.id, bicoNumero: bico.numero, valorCentavos: "valorCentavos" in medida ? medida.valorCentavos : undefined },
  };
  return comChave({ ...v, linhas: [linha, ...v.linhas] });
}

export function alterarQuantidade(v: EstadoVenda, uid: string, quantidade: number): EstadoVenda {
  if (quantidade <= 0) return remover(v, uid);
  return { ...v, linhas: v.linhas.map((l) => (l.uid === uid ? { ...l, quantidade } : l)) };
}

export function trocarModo(v: EstadoVenda, uid: string, modo: "UN" | "CX"): EstadoVenda {
  return { ...v, linhas: v.linhas.map((l) => (l.uid === uid && l.modo !== modo ? { ...l, modo, quantidade: MIL } : l)) };
}

export function remover(v: EstadoVenda, uid: string): EstadoVenda {
  const linhas = v.linhas.filter((l) => l.uid !== uid);
  return linhas.length ? { ...v, linhas } : VENDA_VAZIA;
}

/** Situação dos pagamentos: quanto falta e quanto é troco. */
export function situacaoPagamentos(total: Centavos, pagamentos: Pagamento[]) {
  const pago = pagamentos.reduce((s, p) => s + p.valor, 0);
  const troco = pagamentos.reduce((s, p) => s + (p.forma === "dinheiro" ? Math.max(0, (p.recebido ?? p.valor) - p.valor) : 0), 0);
  const recebidoInsuficiente = pagamentos.some((p) => p.forma === "dinheiro" && (p.recebido ?? p.valor) < p.valor);
  return { pago, falta: total - pago, troco, recebidoInsuficiente, fecha: pago === total && !recebidoInsuficiente };
}

const qtdTexto = (milesimos: number) => (milesimos / MIL).toFixed(3);

/** Pedido no formato de finalizar_venda(). Nunca envia preço: o banco decide. */
export function montarPedido(lojaId: string, v: EstadoVenda, pagamentos: Pagamento[]) {
  if (!v.chave) throw new Error("Venda sem chave");
  return {
    loja_id: lojaId,
    chave: v.chave,
    itens: v.linhas.map((l) =>
      l.etiqueta
        ? { etiqueta: l.etiqueta.codigo }
        : l.combustivel
        ? l.combustivel.valorCentavos !== undefined
          ? { produto_id: l.produtoId, bico_id: l.combustivel.bicoId, valor_centavos: l.combustivel.valorCentavos }
          : { produto_id: l.produtoId, bico_id: l.combustivel.bicoId, quantidade: qtdTexto(l.quantidade) }
        : { produto_id: l.produtoId, quantidade: qtdTexto(l.quantidade), modo: l.modo },
    ),
    pagamentos: pagamentos.map((p) => ({
      forma: p.forma,
      valor_centavos: p.valor,
      ...(p.forma === "dinheiro" ? { recebido_centavos: p.recebido ?? p.valor } : {}),
    })),
    desconto_centavos: v.desconto,
    funcionario_id: v.funcionarioId,
    cliente_id: v.cliente?.id ?? null,
    entrega: v.entrega.ativa ? { ativa: true, taxa_centavos: v.entrega.taxa, endereco: v.entrega.endereco } : { ativa: false },
  };
}

export type PedidoVenda = ReturnType<typeof montarPedido>;
