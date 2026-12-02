/**
 * Planilha de produtos → linhas para importar_produtos(). Puro e testado:
 * valida cada linha antes de enviar, com mensagens por linha.
 */
import { digitoEan13 } from "@/lib/balanca";
import { AVISO_CODIGO_ERRADO, FORMATO_CODIGO, codigoSuspeito } from "@/lib/codigo-barras";
import { escreverCsv, lerCsv } from "@/lib/csv";

export const COLUNAS = [
  "nome",
  "categoria",
  "codigo_barras",
  "unidade",
  "preco",
  "custo",
  "estoque",
  "estoque_minimo",
  "unidades_caixa",
  "preco_caixa",
  "codigo_balanca",
] as const;
type Coluna = (typeof COLUNAS)[number];

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/** Títulos aceitos (com ou sem acento, espaço ou _). */
const APELIDOS: Record<string, Coluna> = {
  nome: "nome", produto: "nome", descricao: "nome",
  categoria: "categoria", grupo: "categoria",
  codigo_barras: "codigo_barras", codigo_de_barras: "codigo_barras", codigo: "codigo_barras", ean: "codigo_barras", gtin: "codigo_barras",
  unidade: "unidade", un: "unidade",
  preco: "preco", preco_venda: "preco", preco_de_venda: "preco", valor: "preco",
  custo: "custo", preco_custo: "custo", preco_de_custo: "custo",
  estoque: "estoque", quantidade: "estoque", estoque_atual: "estoque",
  estoque_minimo: "estoque_minimo", minimo: "estoque_minimo",
  unidades_caixa: "unidades_caixa", unidades_por_caixa: "unidades_caixa", un_caixa: "unidades_caixa", caixa_com: "unidades_caixa",
  preco_caixa: "preco_caixa", preco_da_caixa: "preco_caixa",
  codigo_balanca: "codigo_balanca", codigo_da_balanca: "codigo_balanca", plu: "codigo_balanca",
};

/** "R$ 1.234,56", "12,90", "12.90", "12" → centavos. null se vazio; NaN se inválido. */
export function lerDinheiro(s: string): number | null {
  let t = s.replace(/R\$|\s/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/\.\d{3}$/.test(t) && !/\.\d{1,2}$/.test(t)) t = t.replace(/\./g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100);
}

/** "1,5" ou "1.5" → 1.5 (até 3 casas). null se vazio; NaN se inválido. */
export function lerNumero(s: string): number | null {
  const t = s.replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  if (!/^\d+(\.\d{1,3})?$/.test(t)) return NaN;
  return Number(t);
}

export type LinhaLida = {
  linha: number;
  nome: string;
  categoria: string | null;
  codigo_barras: string | null;
  unidade: "UN" | "KG" | null;
  preco_centavos: number;
  custo_centavos: number | null;
  estoque: number | null;
  estoque_minimo: number | null;
  unidades_caixa: number | null;
  preco_caixa_centavos: number | null;
  codigo_balanca: string | null;
  /** não impedem a importação (ex.: dígito verificador que não bate) */
  avisos: string[];
  erros: string[];
};

export type Planilha = { linhas: LinhaLida[]; erroGeral: string | null; colunasIgnoradas: string[] };

export function lerPlanilha(texto: string, digitosBalanca: number): Planilha {
  const tabela = lerCsv(texto);
  if (tabela.length < 2) return { linhas: [], erroGeral: "A planilha está vazia. Use o modelo e preencha a partir da 2ª linha.", colunasIgnoradas: [] };

  const titulos = tabela[0].map((t) => semAcento(t).replace(/[\s-]+/g, "_"));
  const indice = new Map<Coluna, number>();
  const ignoradas: string[] = [];
  titulos.forEach((t, i) => {
    const col = APELIDOS[t];
    if (col && !indice.has(col)) indice.set(col, i);
    else if (t) ignoradas.push(tabela[0][i].trim());
  });
  if (!indice.has("nome") || !indice.has("preco")) {
    return { linhas: [], erroGeral: "A planilha precisa das colunas “nome” e “preco”. Baixe o modelo para ver o formato.", colunasIgnoradas: ignoradas };
  }

  const codigosVistos = new Map<string, number>();
  const linhas = tabela.slice(1).map((cels, i): LinhaLida => {
    const v = (c: Coluna) => (indice.has(c) ? (cels[indice.get(c)!] ?? "").trim() : "");
    const erros: string[] = [];
    const numero = i + 2;

    const nome = v("nome");
    if (!nome) erros.push("Falta o nome.");
    else if (nome.length > 120) erros.push("Nome muito longo (até 120 letras).");

    const un = semAcento(v("unidade"));
    const unidade = !un ? null : ["un", "und", "unidade", "unid", "pc", "peca"].includes(un) ? "UN" : ["kg", "quilo", "kilo", "quilograma"].includes(un) ? "KG" : undefined;
    if (unidade === undefined) erros.push(`Unidade “${v("unidade")}” inválida: use UN ou KG.`);

    const preco = lerDinheiro(v("preco"));
    if (preco === null) erros.push("Falta o preço.");
    else if (Number.isNaN(preco)) erros.push(`Preço “${v("preco")}” inválido.`);

    const custo = lerDinheiro(v("custo"));
    if (custo !== null && Number.isNaN(custo)) erros.push(`Custo “${v("custo")}” inválido.`);

    const estoque = lerNumero(v("estoque"));
    if (estoque !== null && Number.isNaN(estoque)) erros.push(`Estoque “${v("estoque")}” inválido.`);
    else if (estoque !== null && unidade !== "KG" && !Number.isInteger(estoque)) erros.push("Estoque com vírgula só para produto em KG.");

    const minimo = lerNumero(v("estoque_minimo"));
    if (minimo !== null && Number.isNaN(minimo)) erros.push(`Estoque mínimo “${v("estoque_minimo")}” inválido.`);

    const ucx = lerNumero(v("unidades_caixa"));
    const pcx = lerDinheiro(v("preco_caixa"));
    if ((ucx === null) !== (pcx === null)) erros.push("Para caixa, preencha unidades_caixa e preco_caixa (ou nenhum dos dois).");
    if (ucx !== null && (Number.isNaN(ucx) || !Number.isInteger(ucx) || ucx < 2)) erros.push("unidades_caixa precisa ser um número inteiro de 2 ou mais.");
    if (pcx !== null && Number.isNaN(pcx)) erros.push(`Preço da caixa “${v("preco_caixa")}” inválido.`);
    if (ucx !== null && unidade === "KG") erros.push("Venda por caixa só para produto em UN.");

    const codigo = v("codigo_barras") || null;
    if (codigo && !FORMATO_CODIGO.test(codigo)) erros.push("Código de barras com caracteres inválidos.");
    const avisos = codigo && codigoSuspeito(codigo) ? [AVISO_CODIGO_ERRADO] : [];
    if (codigo) {
      if (codigosVistos.has(codigo)) erros.push(`Código de barras repetido (também na linha ${codigosVistos.get(codigo)}).`);
      else codigosVistos.set(codigo, numero);
    }

    const balanca = v("codigo_balanca") || null;
    if (balanca && unidade !== "KG") erros.push("Código de balança só para produto em KG.");
    if (balanca && !new RegExp(`^\\d{${digitosBalanca}}$`).test(balanca)) erros.push(`O código de balança deve ter ${digitosBalanca} dígitos.`);

    const ok = (n: number | null) => (n === null || Number.isNaN(n) ? null : n);
    return {
      linha: numero,
      nome,
      categoria: v("categoria") || null,
      codigo_barras: codigo,
      unidade: unidade ?? null,
      preco_centavos: ok(preco) ?? 0,
      custo_centavos: ok(custo),
      estoque: ok(estoque),
      estoque_minimo: ok(minimo),
      unidades_caixa: ok(ucx),
      preco_caixa_centavos: ok(pcx),
      codigo_balanca: balanca,
      erros,
      avisos,
    };
  });
  return { linhas, erroGeral: null, colunasIgnoradas: ignoradas };
}

/** Modelo com as colunas certas e 2 linhas de exemplo do segmento. */
export function modeloPlanilha(segmento: "comercio" | "posto" | "distribuidora"): string {
  const ean = (doze: string) => doze + digitoEan13(doze);
  const exemplos: Record<typeof segmento, (string | null)[][]> = {
    comercio: [
      ["Biscoito recheado 140 g", "Mercearia", ean("789100010010"), "UN", "4,50", "2,80", "48", "12", null, null, null],
      ["Linguiça toscana", "Açougue", null, "KG", "24,90", "17,50", "8,5", "2", null, null, "0010"],
    ],
    distribuidora: [
      ["Cerveja lata 350 ml", "Cervejas", ean("789100020010"), "UN", "3,99", "2,90", "240", "48", "12", "44,90", null],
      ["Gelo em cubos 5 kg", "Gelo e carvão", ean("789100020027"), "UN", "12,00", "5,00", "30", "10", null, null, null],
    ],
    posto: [
      ["Água mineral 500 ml", "Conveniência", ean("789100030010"), "UN", "3,50", "1,20", "48", "24", null, null, null],
      ["Óleo de motor 5W30 1 L", "Lubrificantes", ean("789100030027"), "UN", "49,90", "32,00", "12", "4", null, null, null],
    ],
  };
  return escreverCsv([[...COLUNAS], ...exemplos[segmento]]);
}
