import { describe, expect, it } from "vitest";
import {
  adicionarAbastecimento,
  adicionarCaixa,
  adicionarEtiqueta,
  adicionarProduto,
  economiaCaixa,
  alterarQuantidade,
  limiteDesconto,
  montarPedido,
  remover,
  situacaoPagamentos,
  totais,
  totalLinha,
  trocarModo,
  VENDA_VAZIA,
} from "./carrinho";
import type { ProdutoVenda } from "./tipos";

const prod = (p: Partial<ProdutoVenda>): ProdutoVenda => ({
  id: "p",
  nome: "Produto",
  codigoBarras: null,
  codigoBalanca: null,
  unidade: "UN",
  preco: 1000,
  estoque: 10_000,
  estoqueMinimo: 0,
  controlaEstoque: true,
  estoqueContado: true,
  combustivel: false,
  unidadesCaixa: null,
  precoCaixa: null,
  categoriaId: null,
  ...p,
});

const arroz = prod({ id: "arroz", nome: "Arroz", preco: 2790 });
const queijo = prod({ id: "queijo", nome: "Queijo", unidade: "KG", preco: 4990 });
const lata = prod({ id: "lata", nome: "Cerveja lata", preco: 399, unidadesCaixa: 12, precoCaixa: 4490 });
const gasolina = prod({ id: "gas", nome: "Gasolina comum", unidade: "L", preco: 629, combustivel: true });

describe("carrinho", () => {
  it("cria a chave única no primeiro item e mantém nas alterações", () => {
    const v1 = adicionarProduto(VENDA_VAZIA, arroz);
    expect(v1.chave).toMatch(/^[0-9a-f-]{36}$/);
    const v2 = adicionarProduto(v1, arroz);
    expect(v2.chave).toBe(v1.chave);
  });

  it("junta o mesmo produto unitário numa linha só", () => {
    const v = adicionarProduto(adicionarProduto(VENDA_VAZIA, arroz), arroz);
    expect(v.linhas).toHaveLength(1);
    expect(v.linhas[0].quantidade).toBe(2000);
    expect(totais(v).total).toBe(5580);
  });

  it("produto a quilo entra com o peso informado e não junta linhas", () => {
    const v = adicionarProduto(adicionarProduto(VENDA_VAZIA, queijo, 1250), queijo, 500);
    expect(v.linhas).toHaveLength(2);
    expect(totalLinha(v.linhas[1])).toBe(6238); // 1,250 kg × 49,90 = 62,375 → 62,38
  });

  it("troca UN/CX e usa o preço da caixa", () => {
    let v = adicionarProduto(VENDA_VAZIA, lata);
    v = trocarModo(v, v.linhas[0].uid, "CX");
    v = alterarQuantidade(v, v.linhas[0].uid, 2000);
    expect(totais(v).total).toBe(8980);
  });

  it("abastecimento por valor: total exato; por litros: preço × litros", () => {
    const bico = { id: "b1", numero: 3 };
    let v = adicionarAbastecimento(VENDA_VAZIA, gasolina, bico, { valorCentavos: 5000 });
    expect(v.linhas[0].quantidade).toBe(7949);
    expect(totalLinha(v.linhas[0])).toBe(5000);
    v = adicionarAbastecimento(v, gasolina, bico, { litros: 20254 });
    expect(totais(v).total).toBe(5000 + 12740);
  });

  it("remover o último item zera a venda (e a chave)", () => {
    const v = adicionarProduto(VENDA_VAZIA, arroz);
    expect(remover(v, v.linhas[0].uid)).toEqual(VENDA_VAZIA);
  });

  it("desconto e taxa de entrega entram no total", () => {
    const v = { ...adicionarProduto(VENDA_VAZIA, arroz, 10_000), desconto: 1000, entrega: { ativa: true, taxa: 500, endereco: "Rua A" } };
    expect(totais(v)).toEqual({ subtotal: 27900, desconto: 1000, taxa: 500, total: 27400 });
  });

  it("limite de desconto: operador 5%, gerente sem limite", () => {
    expect(limiteDesconto(18490, "operador", 0.05)).toBe(924);
    expect(limiteDesconto(18490, "gerente", 0.05)).toBe(18490);
  });
});

describe("pagamentos", () => {
  it("dividido com troco", () => {
    const s = situacaoPagamentos(3180, [{ forma: "pix", valor: 1000 }, { forma: "dinheiro", valor: 2180, recebido: 5000 }]);
    expect(s).toEqual({ pago: 3180, falta: 0, troco: 2820, recebidoInsuficiente: false, fecha: true });
  });

  it("falta e recebido insuficiente", () => {
    expect(situacaoPagamentos(3180, [{ forma: "pix", valor: 1000 }]).falta).toBe(2180);
    expect(situacaoPagamentos(1000, [{ forma: "dinheiro", valor: 1000, recebido: 500 }]).fecha).toBe(false);
  });
});

describe("montarPedido", () => {
  it("nunca envia preço e formata quantidades com 3 casas", () => {
    let v = adicionarProduto(VENDA_VAZIA, queijo, 1250);
    v = adicionarAbastecimento(v, gasolina, { id: "b1", numero: 1 }, { valorCentavos: 5000 });
    const pedido = montarPedido("loja", { ...v, funcionarioId: "f1" }, [{ forma: "dinheiro", valor: 11238, recebido: 12000 }]);
    expect(pedido.itens).toEqual([
      { produto_id: "gas", bico_id: "b1", valor_centavos: 5000 },
      { produto_id: "queijo", quantidade: "1.250", modo: "UN" },
    ]);
    expect(JSON.stringify(pedido)).not.toMatch(/preco/);
    expect(pedido.pagamentos).toEqual([{ forma: "dinheiro", valor_centavos: 11238, recebido_centavos: 12000 }]);
    expect(pedido.chave).toBe(v.chave);
  });
});

describe("distribuidora e balança (3A)", () => {
  it("+ CX soma caixas na mesma linha; economia da caixa", () => {
    let v = adicionarCaixa(VENDA_VAZIA, lata);
    v = adicionarCaixa(v, lata);
    expect(v.linhas).toHaveLength(1);
    expect(v.linhas[0]).toMatchObject({ modo: "CX", quantidade: 2000 });
    expect(totais(v).total).toBe(8980);
    // 12 × 3,99 = 47,88; caixa 44,90 → economia 2,98
    expect(economiaCaixa(12, 399, 4490)).toBe(298);
    expect(economiaCaixa(12, 399, 5000)).toBe(0);
    expect(economiaCaixa(null, 399, null)).toBe(0);
  });

  it("etiqueta: uma linha por etiqueta, total impresso e pedido só com o código", () => {
    let v = adicionarEtiqueta(VENDA_VAZIA, queijo, "2000200012478", { quantidade: 250, totalFixo: 1247 });
    v = adicionarEtiqueta(v, queijo, "2000200012478", { quantidade: 250, totalFixo: 1247 });
    expect(v.linhas).toHaveLength(2);
    expect(totalLinha(v.linhas[0])).toBe(1247);
    const pedido = montarPedido("loja", v, [{ forma: "pix", valor: 2494 }]);
    expect(pedido.itens).toEqual([{ etiqueta: "2000200012478" }, { etiqueta: "2000200012478" }]);
  });
});
