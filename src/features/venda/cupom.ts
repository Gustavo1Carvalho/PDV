/** Cupom NÃO fiscal: dados e versão em texto (para copiar ou mandar no WhatsApp). */
import { formatarCNPJ, formatarTelefone } from "@/lib/br";
import { formatDataHora } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME, type FormaPagamento } from "@/lib/pagamentos";
import { formatQuantidade, type Unidade } from "@/lib/quantity";

export type CupomDados = {
  loja: { nome: string; cnpj: string | null; telefone: string | null };
  numero: number;
  emitidoEm: string;
  operador: string;
  funcionario: { rotulo: string; nome: string } | null;
  cliente: string | null;
  enderecoEntrega: string | null;
  itens: { nome: string; quantidade: number; unidade: Unidade; preco: number; total: number; detalhe: string | null }[];
  subtotal: number;
  desconto: number;
  taxaEntrega: number;
  total: number;
  pagamentos: { forma: FormaPagamento; valor: number; recebido: number; troco: number }[];
  /** reimpressão (2ª via) */
  segundaVia?: boolean;
  /** venda cancelada: aparece no topo e no fim do cupom */
  cancelamento?: { em: string; por: string; motivo: string } | null;
};

const centro = (s: string, l: number) => {
  const t = s.slice(0, l);
  const esq = Math.floor((l - t.length) / 2);
  return " ".repeat(esq) + t;
};
const lado = (esq: string, dir: string, l: number) => {
  const espaco = Math.max(1, l - esq.length - dir.length);
  return (esq + " ".repeat(espaco) + dir).slice(0, Math.max(l, esq.length + 1 + dir.length));
};
// Intl usa espaço não separável depois de "R$": no texto puro vira espaço comum.
const brl = (c: number, sign?: "always") => formatBRL(c, sign ? { sign } : undefined).replace(/ /g, " ");

export function cupomTexto(c: CupomDados, largura = 40): string {
  const linha = "-".repeat(largura);
  const out: string[] = [];
  out.push(centro(c.loja.nome.toUpperCase(), largura));
  if (c.loja.cnpj) out.push(centro(`CNPJ ${formatarCNPJ(c.loja.cnpj)}`, largura));
  if (c.loja.telefone) out.push(centro(formatarTelefone(c.loja.telefone), largura));
  out.push(linha, centro("CUPOM NÃO FISCAL", largura));
  if (c.segundaVia) out.push(centro("2ª VIA", largura));
  if (c.cancelamento) out.push(centro("*** VENDA CANCELADA ***", largura));
  out.push(linha);
  out.push(lado(`Venda nº ${c.numero}`, formatDataHora(c.emitidoEm), largura), linha);

  for (const i of c.itens) {
    out.push(i.nome.slice(0, largura));
    const qtd = `  ${formatQuantidade(i.quantidade, i.unidade).replace(/ /g, " ")} x ${brl(i.preco)}`;
    out.push(lado(qtd, brl(i.total), largura));
    if (i.detalhe) out.push(`  ${i.detalhe}`.slice(0, largura));
  }

  out.push(linha);
  if (c.desconto || c.taxaEntrega) out.push(lado("Subtotal", brl(c.subtotal), largura));
  if (c.desconto) out.push(lado("Desconto", brl(-c.desconto), largura));
  if (c.taxaEntrega) out.push(lado("Taxa de entrega", brl(c.taxaEntrega), largura));
  out.push(lado("TOTAL", brl(c.total), largura), linha);

  for (const p of c.pagamentos) {
    out.push(lado(FORMA_NOME[p.forma], brl(p.valor), largura));
    if (p.forma === "dinheiro" && p.troco > 0) {
      out.push(lado("  Recebido", brl(p.recebido), largura));
      out.push(lado("  Troco", brl(p.troco), largura));
    }
  }

  out.push(linha);
  out.push(`Operador: ${c.operador}`.slice(0, largura));
  if (c.funcionario) out.push(`${c.funcionario.rotulo}: ${c.funcionario.nome}`.slice(0, largura));
  if (c.cliente) out.push(`Cliente: ${c.cliente}`.slice(0, largura));
  if (c.enderecoEntrega) out.push(`Entrega: ${c.enderecoEntrega}`.slice(0, largura * 2));
  if (c.cancelamento) {
    out.push(linha, centro("VENDA CANCELADA", largura));
    out.push(`Em ${formatDataHora(c.cancelamento.em)}`.slice(0, largura));
    out.push(`Por: ${c.cancelamento.por}`.slice(0, largura));
    out.push(`Motivo: ${c.cancelamento.motivo}`.slice(0, largura * 2));
  }
  out.push(linha, centro("Obrigado pela preferência!", largura), centro("Documento sem valor fiscal", largura));
  return out.join("\n");
}
