/**
 * Lojas de demonstração: uma por segmento (comércio, posto, distribuidora),
 * com ~3 meses de vendas realistas, caixas abertos e fechados, sangrias,
 * clientes, frentistas e códigos de barras.
 *
 * Uso:  npm run db:demo            recria tudo (apaga a demo anterior)
 *       npm run db:demo -- --hoje  só completa até agora, sem apagar nada:
 *                                  fecha caixas esquecidos de dias anteriores
 *                                  e gera os dias que faltam até este momento
 * Só roda num banco LOCAL (trava em src/lib/banco-protegido.mjs). Lê o .env.local. Opcional: DEMO_DIAS (padrão 90), DEMO_SENHA (padrão demo-balcao-2026).
 *
 * As vendas são montadas aqui e gravadas em lote (seria lento demais chamar
 * finalizar_venda 25 mil vezes). Para garantir que os números batem com as
 * regras do banco, o script confere alguns caixas com a função resumo_caixa.
 */
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { ehBancoProtegido, exigirBancoDeTeste } from "../src/lib/banco-protegido.mjs";
import { CONTAS_DEMO, criarTravaDemo } from "./demo-trava.mjs";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const PUBLICA = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!URL || !SECRET || !PUBLICA) {
  console.error("Preencha NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY no .env.local.");
  process.exit(1);
}
// Trava: recriar a demonstração apaga dados, então só no banco de testes.
// No banco de PRODUÇÃO só vale "npm run demo:hoje:producao" (--hoje --producao),
// e mesmo assim só grava nas 3 lojas de demonstração (scripts/demo-trava.mjs).
const PRODUCAO = ehBancoProtegido(URL);
try {
  if (!PRODUCAO) exigirBancoDeTeste(URL, "Os scripts de demonstração");
  else if (!(process.argv.includes("--hoje") && process.argv.includes("--producao"))) {
    throw new Error(
      "\n✖ No banco de PRODUÇÃO o script de demonstração só roda como\n" +
        "  npm run demo:hoje:producao  (atualiza só as 3 lojas de demonstração).\n" +
        "  Nada foi alterado.\n",
    );
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
/** Só no banco de produção: confere cada gravação (criada depois de achar as lojas). */
let trava = null;
const DIAS = Number(process.env.DEMO_DIAS ?? 90);
const SENHA = process.env.DEMO_SENHA ?? "demo-balcao-2026";
const DONO = { email: "demo@balcao.test", nome: "Ana Ribeiro" };
const OPERADOR = { email: "demo-operador@balcao.test", nome: "Carlos Souza" };

const admin = createClient(URL, SECRET, { auth: { persistSession: false } });

// ── Sorteio reproduzível ─────────────────────────────────────────────────────
let semente = 20261130;
function rand() {
  semente |= 0;
  semente = (semente + 0x6d2b79f5) | 0;
  let t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const chance = (p) => rand() < p;
const inteiro = (a, b) => a + Math.floor(rand() * (b - a + 1));
const entre = (a, b) => a + rand() * (b - a);
function sortear(pesos) {
  const itens = Object.entries(pesos);
  let r = rand() * itens.reduce((s, [, p]) => s + p, 0);
  for (const [k, p] of itens) if ((r -= p) <= 0) return k;
  return itens.at(-1)[0];
}
function poisson(lambda) {
  const l = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rand();
  } while (p > l);
  return k - 1;
}
/** total = quantidade × preço, meio para cima (igual ao banco). */
const totalItem = (qtdMil, preco) => Math.floor((qtdMil * preco + 500) / 1000);

// ── Datas no fuso de São Paulo (sem horário de verão desde 2019) ─────────────
const AGORA = Date.now();
const HOJE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(AGORA));
function dia(diasAtras) {
  const [a, m, d] = HOJE.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d - diasAtras));
  const ymd = dt.toISOString().slice(0, 10);
  return { ymd, semana: dt.getUTCDay(), inicio: new Date(`${ymd}T00:00:00-03:00`).getTime() };
}
const iso = (ms) => new Date(ms).toISOString();

// ── Código de barras EAN-13 (fictício, com dígito verificador válido) ────────
const codigos = new Map();
function ean(nome) {
  if (!codigos.has(nome)) {
    const base = `78960${String(1000 + codigos.size * 37).padStart(7, "0")}`;
    const soma = [...base].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
    codigos.set(nome, base + ((10 - (soma % 10)) % 10));
  }
  return codigos.get(nome);
}

// ── Como cada segmento vende ─────────────────────────────────────────────────
const SEGMENTOS = {
  comercio: {
    nome: "Mercadinho Bom Dia",
    telefone: "1133224455",
    fundo: 10000,
    limiteGaveta: 50000,
    turnos: (semana) => (semana === 0 ? [[7, 13, "dono"]] : [[7, 14, "dono"], [14, 21, "operador"]]),
    porHora: { 7: 4, 8: 7, 9: 8, 10: 9, 11: 10, 12: 8, 13: 6, 14: 5, 15: 5, 16: 6, 17: 9, 18: 11, 19: 9, 20: 5 },
    semana: [0.9, 0.9, 0.85, 0.9, 0.95, 1.1, 1.3],
    formas: { pix: 38, debito: 27, credito: 14, dinheiro: 19, prazo: 2 },
    produtos: {
      "Arroz branco tipo 1 5 kg": 6, "Feijão carioca 1 kg": 6, "Açúcar refinado 1 kg": 5, "Café torrado e moído 500 g": 6,
      "Óleo de soja 900 ml": 5, "Macarrão espaguete 500 g": 5, "Banana prata": 7, "Tomate": 6, "Batata": 5, "Pão francês": 14,
      "Queijo muçarela fatiado": 4, "Presunto fatiado": 4, "Leite integral 1 L": 10, "Refrigerante cola 2 L": 7,
      "Água mineral 500 ml": 6, "Detergente neutro 500 ml": 4, "Sabão em pó 1 kg": 3,
    },
    quilos: { "Banana prata": [0.5, 2], Tomate: [0.3, 1.5], Batata: [0.5, 2.5], "Pão francês": [0.15, 0.9], "Queijo muçarela fatiado": [0.15, 0.5], "Presunto fatiado": [0.1, 0.4] },
    funcionarios: [],
    clientes: [
      { nome: "Maria Aparecida Souza", telefone: "11987650001", limite_credito_centavos: 30000 },
      { nome: "José Ferreira", telefone: "11987650002", limite_credito_centavos: 15000, perfil: "estourado" },
      { nome: "Luciana Alves", telefone: "11987650003" },
      { nome: "Antônio Pereira", telefone: "11987650004", perfil: "atrasado" },
      { nome: "Rosângela Lima", telefone: "11987650005" },
    ],
    estoqueEspecial: { "Café torrado e moído 500 g": 5, "Sabão em pó 1 kg": 0 },
  },
  posto: {
    nome: "Posto Rota Sul",
    telefone: "1144556677",
    fundo: 20000,
    limiteGaveta: 80000,
    turnos: () => [[6, 14, "dono"], [14, 22, "operador"]],
    porHora: { 6: 6, 7: 10, 8: 9, 9: 7, 10: 7, 11: 8, 12: 9, 13: 8, 14: 7, 15: 7, 16: 9, 17: 12, 18: 13, 19: 10, 20: 7, 21: 5 },
    semana: [0.85, 0.95, 0.95, 0.95, 1, 1.15, 1.1],
    formas: { pix: 30, debito: 28, credito: 27, dinheiro: 13, prazo: 2 },
    combustiveis: { "Gasolina comum": 48, Etanol: 26, "Diesel S10": 14, "Gasolina aditivada": 12 },
    // preço antes do reajuste de ~45 dias atrás
    precoAntigo: { "Gasolina comum": 619, "Gasolina aditivada": 639, Etanol: 449, "Diesel S10": 599 },
    valores: { 2000: 3, 3000: 6, 4000: 6, 5000: 14, 6000: 5, 7000: 3, 8000: 6, 10000: 12, 12000: 3, 15000: 6, 20000: 5 },
    valoresDiesel: { 10000: 3, 15000: 4, 20000: 6, 25000: 3, 30000: 4, 40000: 3 },
    produtos: {
      "Água mineral 500 ml": 8, "Refrigerante lata 350 ml": 7, "Energético 473 ml": 4, "Salgadinho 80 g": 4,
      "Chocolate 90 g": 4, "Gelo em cubos 5 kg": 3, "Óleo de motor 5W30 1 L": 1, "Aditivo para radiador 1 L": 0.7,
    },
    funcionarios: [
      { nome: "Zé Carlos", funcao: "frentista", turno: "dono" },
      { nome: "Marta", funcao: "frentista", turno: "dono" },
      { nome: "Rogério", funcao: "frentista", turno: "operador" },
      { nome: "Lucas", funcao: "frentista", turno: "operador" },
    ],
    clientes: [
      { nome: "Transportes Vale Verde", telefone: "1140028922", limite_credito_centavos: 500000 },
      { nome: "Construtora Pedra Firme", telefone: "1140028933", perfil: "atrasado" },
      { nome: "Oficina do Beto", telefone: "11987650044", limite_credito_centavos: 80000, perfil: "estourado" },
    ],
    estoqueEspecial: { "Energético 473 ml": 4 },
    tanques: { "Gasolina comum": 0.52, "Gasolina aditivada": 0.38, Etanol: 0.61, "Diesel S10": 0.11 },
  },
  distribuidora: {
    nome: "Distribuidora Gelada",
    telefone: "1155667788",
    fundo: 15000,
    limiteGaveta: 60000,
    turnos: (semana) => (semana === 0 ? [[10, 16, "dono"]] : semana >= 5 ? [[9, 15, "dono"], [15, 23, "operador"]] : [[9, 15, "dono"], [15, 22, "operador"]]),
    porHora: { 9: 2, 10: 2, 11: 3, 12: 3, 13: 2, 14: 2, 15: 2, 16: 3, 17: 5, 18: 7, 19: 8, 20: 7, 21: 5, 22: 3 },
    semana: [1.2, 0.7, 0.8, 0.85, 1, 1.4, 1.7],
    formas: { pix: 45, debito: 20, credito: 15, dinheiro: 14, prazo: 6 },
    produtos: {
      "Cerveja lata 350 ml": 14, "Cerveja lata 473 ml": 8, "Cerveja long neck 330 ml": 6, "Cerveja garrafa 600 ml": 5,
      "Refrigerante cola 2 L": 5, "Refrigerante guaraná 2 L": 4, "Refrigerante lata 350 ml": 3, "Água mineral 500 ml": 4,
      "Água mineral 1,5 L": 3, "Água de coco 1 L": 1.5, "Energético 2 L": 2, "Vodka 1 L": 1.5, "Cachaça 965 ml": 1.5,
      "Gelo em cubos 5 kg": 6, "Carvão vegetal 3 kg": 3,
    },
    funcionarios: [
      { nome: "Fernanda", funcao: "vendedor", turno: "dono" },
      { nome: "Diego", funcao: "vendedor", turno: "operador" },
      { nome: "Paulo", funcao: "entregador", turno: null },
    ],
    clientes: [
      { nome: "Bar do Toninho", telefone: "11976540001", endereco: "Rua das Flores, 120 - Centro", limite_credito_centavos: 150000 },
      { nome: "Lanchonete Esquina", telefone: "11976540002", endereco: "Av. Brasil, 845 - Vila Nova", limite_credito_centavos: 80000, perfil: "estourado" },
      { nome: "Restaurante Sabor Caseiro", telefone: "11976540003", endereco: "Rua XV de Novembro, 300 - Centro" },
      { nome: "Espetaria Brasa Viva", telefone: "11976540004", endereco: "Rua dos Ipês, 55 - Jardim América", perfil: "atrasado" },
      { nome: "Renato Dias", telefone: "11976540005", endereco: "Rua Acácia, 78 - Jardim Primavera" },
      { nome: "Juliana Costa", telefone: "11976540006", endereco: "Rua Palmeira, 12, ap. 31 - Vila Nova" },
      { nome: "Marcos Vieira", telefone: "11976540007", endereco: "Travessa do Sol, 9 - Centro" },
    ],
    estoqueEspecial: { "Carvão vegetal 3 kg": 3, "Vodka 1 L": 0 },
  },
};

/**
 * Perfis de fiado (em dias atrás). "atrasado": compra a prazo até 45 dias atrás
 * e para de pagar e de comprar; "estourado": para de pagar há 20 dias e segue
 * comprando até passar do limite.
 */
/** Motivos (pesos) das vendas canceladas da demo. */
const MOTIVOS_CANCELAMENTO = {
  geral: { "Cliente desistiu da compra": 35, "Lançado em duplicidade": 25, "Produto errado no caixa": 20, "Cliente sem dinheiro suficiente": 12, "Preço errado na etiqueta": 8 },
  posto: { "Cliente desistiu": 25, "Lançado em duplicidade": 30, "Bico errado no lançamento": 25, "Valor errado na bomba": 20 },
};

const PERFIS_FIADO = {
  atrasado: { ultimoPagamento: 45, ultimaCompra: 33 },
  estourado: { ultimoPagamento: 20 },
};

// ── Passo 1: apagar a demo anterior ──────────────────────────────────────────
async function acharUsuario(email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const u = data.users.find((x) => x.email === email);
    if (u || data.users.length < 1000) return u ?? null;
  }
  return null;
}

async function apagarDemo() {
  for (const { email } of [DONO, OPERADOR]) {
    const u = await acharUsuario(email);
    if (!u) continue;
    const { data: lojas } = await admin.from("lojas").select("id").eq("criada_por", u.id);
    for (const { id } of lojas ?? []) {
      // Em partes, para não estourar o tempo limite de uma consulta só.
      for (let d = DIAS + 30; d >= -1; d -= 10) {
        const ate = iso(AGORA - d * 864e5 + 10 * 864e5);
        const { error } = await admin.from("vendas").delete().eq("loja_id", id).lt("created_at", ate);
        if (error) throw error;
      }
      const { error } = await admin.from("lojas").delete().eq("id", id);
      if (error) throw error;
    }
    const { error } = await admin.auth.admin.deleteUser(u.id);
    if (error) throw error;
    console.log(`  demo anterior apagada (${email})`);
  }
}

// ── Passo 2: usuários e lojas ────────────────────────────────────────────────
async function criarUsuario({ email, nome }) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: SENHA, email_confirm: true, user_metadata: { nome } });
  if (error) throw error;
  return data.user.id;
}

async function inserir(tabela, linhas, tamanho = 1000) {
  trava?.conferirInsercao(tabela, linhas);
  for (let i = 0; i < linhas.length; i += tamanho) {
    const { error } = await admin.from(tabela).insert(linhas.slice(i, i + tamanho));
    if (error) throw new Error(`${tabela}: ${error.message}`);
  }
}

/** Dados de uma loja da demo que já existe (para gerar vendas). */
async function carregarLoja(lojaId, segmento) {
  const [funcionarios, clientes, produtos, bicos] = await Promise.all([
    admin.from("funcionarios").select("id, nome").eq("loja_id", lojaId),
    admin.from("clientes").select("id, nome, endereco").eq("loja_id", lojaId),
    admin
      .from("produtos")
      .select("id, nome, unidade, preco_centavos, estoque_minimo, combustivel, unidades_caixa, preco_caixa_centavos, produto_custos(custo_centavos)")
      .eq("loja_id", lojaId),
    admin.from("bicos").select("id, tanques(id, produto_id, capacidade_litros)").eq("loja_id", lojaId),
  ]);
  const erro = funcionarios.error ?? clientes.error ?? produtos.error ?? bicos.error;
  if (erro) throw erro;
  return { lojaId, cfg: SEGMENTOS[segmento], segmento, funcionarios: funcionarios.data, clientes: clientes.data, produtos: produtos.data, bicos: bicos.data };
}

async function prepararLoja(dono, segmento, ids) {
  const cfg = SEGMENTOS[segmento];
  // Só o administrador cria loja (sem cadastro livre): com a chave de serviço.
  const { data: lojaId, error } = await admin.rpc("_criar_loja", { p_dono: ids.dono, p_nome: cfg.nome, p_segmento: segmento, p_telefone: cfg.telefone });
  if (error) throw error;
  // Loja de demonstração: sempre liberada, sem cobrança.
  const { error: eDemo } = await admin.from("lojas").update({ demo: true }).eq("id", lojaId);
  if (eDemo) throw eDemo;
  // Na demonstração o catálogo faz papel de lista real da loja: sem a etiqueta "exemplo".
  for (const tabela of ["produtos", "categorias"]) {
    const { error: eEx } = await admin.from(tabela).update({ exemplo: false }).eq("loja_id", lojaId);
    if (eEx) throw eEx;
  }
  await inserir("membros", [{ loja_id: lojaId, user_id: ids.operador, papel: "operador" }]);
  if (cfg.funcionarios.length) await inserir("funcionarios", cfg.funcionarios.map(({ nome, funcao }) => ({ loja_id: lojaId, nome, funcao })));
  // "perfil" é só do gerador (não é coluna)
  await inserir("clientes", cfg.clientes.map((c) => ({ loja_id: lojaId, nome: c.nome, telefone: c.telefone, endereco: c.endereco, limite_credito_centavos: c.limite_credito_centavos })));

  const loja = await carregarLoja(lojaId, segmento);
  const { produtos, bicos } = loja;

  // Códigos de barras, estoque contado e tanques medidos.
  const contadoEm = iso(AGORA - (DIAS - 5) * 864e5);
  let balanca = 0; // produtos de quilo ganham código de balança: 0001, 0002…
  for (const p of produtos) {
    if (p.combustivel) continue;
    const min = Number(p.estoque_minimo);
    const especial = cfg.estoqueEspecial?.[p.nome];
    const estoque = especial ?? (p.unidade === "KG" ? Number(entre(min * 1.5, min * 6).toFixed(3)) : inteiro(Math.ceil(min * 1.3), Math.max(2, min * 5)));
    const { error: e } = await admin
      .from("produtos")
      .update({
        codigo_balanca: p.unidade === "KG" ? String(++balanca).padStart(4, "0") : null,
        estoque,
        estoque_contado_em: contadoEm,
      })
      .eq("id", p.id);
    if (e) throw e;
  }
  const codigos = produtos
    .filter((p) => !p.combustivel && p.unidade !== "KG")
    .map((p) => ({ loja_id: lojaId, produto_id: p.id, codigo: ean(p.nome), criado_por: ids.dono, criado_em: contadoEm }));
  await inserir("produto_codigos", codigos);
  for (const b of bicos) {
    const prod = produtos.find((p) => p.id === b.tanques.produto_id);
    const nivel = cfg.tanques?.[prod.nome] ?? 0.5;
    await admin
      .from("tanques")
      .update({ estoque_litros: Math.round(Number(b.tanques.capacidade_litros) * nivel), estoque_contado_em: contadoEm })
      .eq("id", b.tanques.id);
  }

  return loja;
}

// ── Passo 3: gerar vendas ────────────────────────────────────────────────────
/**
 * Gera os dias de `inicio.desde` (dias atrás) até hoje, continuando a
 * numeração e o fundo de troco de onde a loja parou.
 */
function gerarLoja(loja, ids, inicio = {}) {
  const { lojaId, cfg, segmento, funcionarios, clientes, produtos, bicos } = loja;
  const porNome = new Map(produtos.map((p) => [p.nome, p]));
  // produto_custos é 1 para 1: a API pode devolver objeto ou lista.
  const custo = (p) => {
    const c = Array.isArray(p.produto_custos) ? p.produto_custos[0] : p.produto_custos;
    if (!c) throw new Error(`Produto sem custo: ${p.nome}`);
    return c.custo_centavos;
  };
  const funcPor = new Map(funcionarios.map((f) => [f.nome, f.id]));
  const nomeFunc = new Map(funcionarios.map((f) => [f.id, f.nome]));
  const out = { caixas: [], vendas: [], itens: [], custos: [], pagamentos: [], movimentos: [], recebimentos: [] };
  let numVenda = inicio.numVenda ?? 0;
  let numCaixa = inicio.numCaixa ?? 0;
  let numRecebimento = inicio.numRecebimento ?? 0;
  // quanto cada cliente deve (fiado), para gerar os pagamentos
  const deve = new Map(inicio.deve ?? []);
  let fundo = inicio.fundo ?? cfg.fundo;

  // Fiado com cara de loja de verdade (ver PERFIS_FIADO): um cliente acima do
  // limite e um sem pagar nada há mais de 30 dias em cada loja.
  const cfgCliente = (c) => cfg.clientes.find((x) => x.nome === c.nome) ?? {};
  const atrasado = clientes.find((c) => cfgCliente(c).perfil === "atrasado");
  const estourado = clientes.find((c) => cfgCliente(c).perfil === "estourado");
  // até onde o estourado vai: 5% a 30% acima do limite (um gerente vendeu com o aviso)
  const tetoEstourado = estourado ? Math.round(cfgCliente(estourado).limite_credito_centavos * entre(1.05, 1.3)) : 0;
  const diasDesde = (em) => (AGORA - em) / 864e5;
  /** O cliente deixou de pagar nesta data? */
  const semPagar = (clienteId, em) =>
    (clienteId === atrasado?.id && diasDesde(em) < PERFIS_FIADO.atrasado.ultimoPagamento) ||
    (clienteId === estourado?.id && diasDesde(em) < PERFIS_FIADO.estourado.ultimoPagamento);
  /**
   * A venda a prazo cabe no limite? Fora do perfil "estourado", quem passaria
   * do limite paga de outro jeito (como o operador faria no caixa).
   */
  function cabeNoLimite(cliente, total, em) {
    const limite = cfgCliente(cliente).limite_credito_centavos;
    const saldo = deve.get(cliente.id) ?? 0;
    if (limite == null || saldo + total <= limite) return true;
    return cliente === estourado && diasDesde(em) < PERFIS_FIADO.estourado.ultimoPagamento && saldo < tetoEstourado;
  }

  /** Cliente de uma venda a prazo. */
  function clienteDoFiado(em) {
    const dias = diasDesde(em);
    const { ultimoPagamento, ultimaCompra } = PERFIS_FIADO.atrasado;
    if (atrasado && dias < ultimoPagamento && dias >= ultimaCompra) return atrasado;
    const estouradoCompra = estourado && (deve.get(estourado.id) ?? 0) < tetoEstourado;
    if (estouradoCompra && dias < PERFIS_FIADO.estourado.ultimoPagamento) return estourado;
    for (;;) {
      const c = clientes[inteiro(0, clientes.length - 1)];
      if (c === atrasado && dias < ultimaCompra) continue; // sumiu
      if (c === estourado && dias < PERFIS_FIADO.estourado.ultimoPagamento && !estouradoCompra) continue; // bloqueado
      return c;
    }
  }

  function itemNormal(p) {
    const caixa = segmento === "distribuidora" && p.unidades_caixa && chance(0.45);
    if (caixa) {
      const q = Number(sortear({ 1: 60, 2: 25, 3: 9, 4: 4, 5: 2 }));
      return { p, modo: "CX", qtdMil: q * 1000, baseMil: q * p.unidades_caixa * 1000, preco: p.preco_caixa_centavos, total: q * p.preco_caixa_centavos, custoUn: custo(p) * p.unidades_caixa };
    }
    let qtdMil;
    if (p.unidade === "KG") {
      const [a, b] = cfg.quilos?.[p.nome] ?? [0.3, 1.5];
      qtdMil = Math.round(entre(a, b) * 1000);
    } else if (segmento === "distribuidora") {
      qtdMil = Number(sortear({ 1: 20, 2: 18, 3: 10, 4: 8, 6: 12, 8: 5, 10: 4, 12: 6 })) * 1000;
    } else {
      qtdMil = Number(sortear({ 1: 75, 2: 18, 3: 7 })) * 1000;
    }
    return { p, modo: "UN", qtdMil, baseMil: qtdMil, preco: p.preco_centavos, total: totalItem(qtdMil, p.preco_centavos), custoUn: custo(p) };
  }

  function itemCombustivel(diasAtras) {
    const nome = sortear(cfg.combustiveis);
    const p = porNome.get(nome);
    const bico = bicos.find((b) => b.tanques.produto_id === p.id);
    const antigo = diasAtras > 45;
    const preco = antigo ? cfg.precoAntigo[nome] : p.preco_centavos;
    const custoUn = custo(p) - (antigo ? 8 : 0);
    let qtdMil;
    let total;
    if (chance(0.18)) {
      qtdMil = inteiro(nome === "Diesel S10" ? 40000 : 20000, nome === "Diesel S10" ? 150000 : 50000);
      total = totalItem(qtdMil, preco);
    } else {
      total = Number(sortear(nome === "Diesel S10" ? cfg.valoresDiesel : cfg.valores));
      qtdMil = Math.floor((total * 1000) / preco);
    }
    return { p, modo: "UN", qtdMil, baseMil: qtdMil, preco, total, custoUn, bicoId: bico.id, tanqueId: bico.tanques.id };
  }

  function montarItens(diasAtras, fimDeSemana) {
    if (segmento === "posto") {
      const itens = [];
      const soLoja = chance(0.15);
      if (!soLoja) itens.push(itemCombustivel(diasAtras));
      if (soLoja || chance(0.12)) {
        const n = soLoja ? inteiro(1, 3) : 1;
        const usados = new Set();
        for (let i = 0; i < n; i++) {
          const nome = sortear(cfg.produtos);
          if (usados.has(nome)) continue;
          usados.add(nome);
          itens.push(itemNormal(porNome.get(nome)));
        }
      }
      return itens;
    }
    const pesos = { ...cfg.produtos };
    if (segmento === "distribuidora" && fimDeSemana) {
      for (const k of ["Gelo em cubos 5 kg", "Carvão vegetal 3 kg", "Cerveja lata 350 ml", "Cerveja garrafa 600 ml"]) pesos[k] *= 2;
    }
    let n = 1;
    while (n < (segmento === "distribuidora" ? 5 : 8) && chance(0.55)) n++;
    const usados = new Set();
    const itens = [];
    for (let i = 0; i < n; i++) {
      const nome = sortear(pesos);
      if (usados.has(nome)) continue;
      usados.add(nome);
      itens.push(itemNormal(porNome.get(nome)));
    }
    return itens;
  }

  function recebidoEmDinheiro(valor) {
    const tipo = sortear({ exato: 35, 1000: 25, 5000: 25, 10000: 15 });
    if (tipo === "exato") return valor;
    const passo = Number(tipo);
    return Math.max(valor, Math.ceil(valor / passo) * passo);
  }

  for (let d = inicio.desde ?? DIAS; d >= 0; d--) {
    const { semana, inicio } = dia(d);
    const crescimento = 0.88 + 0.24 * ((DIAS - d) / DIAS);
    const ruido = entre(0.85, 1.15);
    const fimDeSemana = semana === 0 || semana >= 5;

    for (const [hIni, hFim, quem] of cfg.turnos(semana)) {
      const abertoEm = inicio + hIni * 36e5 - inteiro(2, 12) * 6e4;
      if (abertoEm > AGORA) continue;
      const fechadoEm = inicio + hFim * 36e5 + inteiro(3, 15) * 6e4;
      const aberto = fechadoEm > AGORA; // turno de agora: o caixa fica aberto
      const operadorId = ids[quem];
      const caixaId = randomUUID();
      numCaixa++;
      const frentistas = cfg.funcionarios.filter((f) => f.turno === quem).map((f) => funcPor.get(f.nome));

      const r = {
        vendas: 0, total: 0, descontos: 0, sup: 0, sang: 0,
        porForma: { pix: 0, dinheiro: 0, debito: 0, credito: 0, prazo: 0 },
        func: new Map(),
        rec: { quantidade: 0, total: 0, porForma: {} },
        canc: { vendas: 0, total: 0 },
      };
      let gaveta = fundo;
      const movs = [];
      if (chance(0.06)) {
        movs.push({ tipo: "suprimento", valor: 5000, motivo: "Troco em moedas", em: abertoEm + 5 * 6e4 });
        r.sup += 5000;
        gaveta += 5000;
      }

      // horários das vendas do turno
      const horarios = [];
      for (let h = hIni; h < hFim; h++) {
        const base = cfg.porHora[h] ?? 2;
        const n = poisson(base * cfg.semana[semana] * crescimento * ruido * 0.9);
        for (let i = 0; i < n; i++) horarios.push(inicio + h * 36e5 + Math.floor(rand() * 36e5));
      }
      horarios.sort((a, b) => a - b);

      // Pagamentos de fiado neste turno: decididos pelo que cada cliente deve agora
      // (no turno a dívida só cresce, então o pagamento nunca passa do saldo).
      for (const [clienteId, saldo] of deve) {
        if (saldo <= 0 || !chance(0.12)) continue;
        const em = abertoEm + Math.floor(rand() * (fechadoEm - abertoEm - 30 * 6e4)) + 10 * 6e4;
        if (em > AGORA - 6e4 || semPagar(clienteId, em)) continue;
        const valor = chance(0.65) ? saldo : Math.min(saldo, Math.max(1000, Math.floor(saldo / 2 / 1000) * 1000));
        const forma = sortear({ pix: 50, dinheiro: 40, debito: 10 });
        const recebido = forma === "dinheiro" ? recebidoEmDinheiro(valor) : valor;
        numRecebimento++;
        out.recebimentos.push({
          loja_id: lojaId, numero: numRecebimento, cliente_id: clienteId, caixa_id: caixaId, forma, valor_centavos: valor,
          recebido_centavos: recebido, troco_centavos: recebido - valor, chave_idempotencia: randomUUID(), criado_por: operadorId, created_at: iso(em),
        });
        deve.set(clienteId, saldo - valor);
        r.rec.quantidade++;
        r.rec.total += valor;
        r.rec.porForma[forma] = (r.rec.porForma[forma] ?? 0) + valor;
        if (forma === "dinheiro") gaveta += valor;
      }

      for (const em of horarios) {
        if (em > AGORA - 6e4) break;
        const itens = montarItens(d, fimDeSemana);
        if (!itens.length) continue;
        const subtotal = itens.reduce((s, i) => s + i.total, 0);
        const temComb = itens.some((i) => i.bicoId);

        let funcionarioId = null;
        if (temComb) funcionarioId = frentistas[inteiro(0, frentistas.length - 1)];
        else if (segmento === "distribuidora" && frentistas.length && chance(0.5)) funcionarioId = frentistas[0];

        let forma = sortear(cfg.formas);
        let cliente = null;
        let entrega = false;
        let taxa = 0;
        if (segmento === "distribuidora" && chance(0.22)) {
          entrega = true;
          cliente = clientes[inteiro(0, clientes.length - 1)];
          taxa = Number(sortear({ 500: 4, 700: 3, 800: 2, 1000: 1 }));
        }
        if (forma === "prazo") cliente ??= clienteDoFiado(em);

        let desconto = 0;
        if (subtotal > 2000 && chance(0.03)) {
          desconto = subtotal % 100 || inteiro(1, 5) * 100;
          desconto = Math.min(desconto, Math.floor(subtotal * 0.05));
        }
        const total = subtotal - desconto + taxa;
        if (forma === "prazo" && !cabeNoLimite(cliente, total, em)) forma = sortear({ pix: 60, dinheiro: 40 });

        // pagamentos (4% dividem Pix + dinheiro)
        const pags = [];
        if (total > 3000 && forma !== "prazo" && chance(0.04)) {
          const dinheiro = Math.floor((total * entre(0.2, 0.6)) / 1000) * 1000 || 1000;
          pags.push({ forma: "dinheiro", valor: dinheiro, recebido: dinheiro });
          pags.push({ forma: "pix", valor: total - dinheiro, recebido: total - dinheiro });
        } else {
          pags.push({ forma, valor: total, recebido: forma === "dinheiro" ? recebidoEmDinheiro(total) : total });
        }

        // Poucas vendas canceladas (com o caixa ainda aberto, por quem vendeu), para o
        // relatório de cancelamentos. A prazo e entrega ficam de fora (mexeriam no fiado).
        // Algumas em dinheiro são canceladas bem depois (35 min a 2h30), caso que o
        // relatório destaca.
        const tardia = forma === "dinheiro" && chance(0.3);
        const canceladaEm = em + (tardia ? inteiro(35, 150) : inteiro(1, 8)) * 6e4;
        const cancelada = forma !== "prazo" && !entrega && chance(0.004) && canceladaEm < Math.min(fechadoEm, AGORA) - 6e4;

        const vendaId = randomUUID();
        numVenda++;
        out.vendas.push({
          id: vendaId, loja_id: lojaId, numero: numVenda, caixa_id: caixaId, operador_id: operadorId,
          funcionario_id: funcionarioId, cliente_id: cliente?.id ?? null, chave_idempotencia: randomUUID(),
          subtotal_centavos: subtotal, desconto_centavos: desconto, taxa_entrega_centavos: taxa, total_centavos: total,
          entrega, endereco_entrega: entrega ? cliente.endereco : null, created_at: iso(em),
          // Em lote, todas as linhas precisam das mesmas colunas: uma linha sem
          // "status" iria como nulo (e não com o padrão do banco).
          status: cancelada ? "cancelada" : "concluida",
          cancelada_em: cancelada ? iso(canceladaEm) : null,
          cancelada_por: cancelada ? operadorId : null,
          motivo_cancelamento: cancelada ? sortear(segmento === "posto" ? MOTIVOS_CANCELAMENTO.posto : MOTIVOS_CANCELAMENTO.geral) : null,
        });
        for (const i of itens) {
          const itemId = randomUUID();
          out.itens.push({
            id: itemId, loja_id: lojaId, venda_id: vendaId, produto_id: i.p.id, nome: i.p.nome, unidade: i.p.unidade, modo: i.modo,
            unidades_caixa: i.modo === "CX" ? i.p.unidades_caixa : null, quantidade: (i.qtdMil / 1000).toFixed(3),
            quantidade_base: (i.baseMil / 1000).toFixed(3), preco_unitario_centavos: i.preco, total_centavos: i.total,
            combustivel: !!i.bicoId, bico_id: i.bicoId ?? null, tanque_id: i.tanqueId ?? null,
          });
          out.custos.push({ item_id: itemId, loja_id: lojaId, custo_unitario_centavos: i.custoUn });
        }
        for (const p of pags) {
          out.pagamentos.push({ loja_id: lojaId, venda_id: vendaId, forma: p.forma, valor_centavos: p.valor, recebido_centavos: p.recebido, troco_centavos: p.recebido - p.valor });
          if (cancelada) continue; // não conta no caixa nem no acerto
          r.porForma[p.forma] += p.valor;
          if (p.forma === "dinheiro") gaveta += p.valor;
          if (p.forma === "prazo") deve.set(cliente.id, (deve.get(cliente.id) ?? 0) + p.valor);
        }

        if (cancelada) {
          r.canc.vendas++;
          r.canc.total += total;
          continue;
        }
        r.vendas++;
        r.total += total;
        r.descontos += desconto;
        if (funcionarioId) {
          const f = r.func.get(funcionarioId) ?? { vendas: 0, total: 0, litrosMil: 0, abastecimentos: 0, porForma: {} };
          f.vendas++;
          f.total += total;
          for (const i of itens) {
            if (!i.bicoId) continue;
            f.litrosMil += i.qtdMil;
            f.abastecimentos++;
          }
          for (const p of pags) f.porForma[p.forma] = (f.porForma[p.forma] ?? 0) + p.valor;
          r.func.set(funcionarioId, f);
        }

        // gaveta cheia: sangria para o cofre
        if (gaveta > cfg.limiteGaveta) {
          const valor = Math.floor((gaveta - fundo) / 5000) * 5000;
          if (valor > 0) {
            movs.push({ tipo: "sangria", valor, motivo: "Cofre", em: em + inteiro(1, 5) * 6e4 });
            r.sang += valor;
            gaveta -= valor;
          }
        }
      }

      for (const m of movs) {
        if (m.em > AGORA) continue;
        out.movimentos.push({ loja_id: lojaId, caixa_id: caixaId, tipo: m.tipo, valor_centavos: m.valor, motivo: m.motivo, criado_por: operadorId, created_at: iso(m.em) });
      }

      const caixa = { id: caixaId, loja_id: lojaId, numero: numCaixa, operador_id: operadorId, fundo_centavos: fundo, aberto_em: iso(abertoEm) };
      if (aberto) {
        out.caixas.push({ ...caixa, status: "aberto" });
        continue;
      }

      const esperado = fundo + r.porForma.dinheiro + r.sup - r.sang + (r.rec.porForma.dinheiro ?? 0);
      const diferenca = chance(0.8) ? 0 : chance(0.6) ? -inteiro(5, 50) * 10 : chance(0.6) ? inteiro(1, 20) * 10 : -inteiro(50, 200) * 10;
      const contado = Math.max(0, esperado + diferenca);
      const deixado = Math.min(cfg.fundo, contado);
      const porFuncionario = [...r.func.entries()]
        .map(([id, f]) => ({
          funcionario_id: id, nome: nomeFunc.get(id), vendas: f.vendas, total: f.total,
          litros: f.litrosMil / 1000, abastecimentos: f.abastecimentos, por_forma: f.porForma,
        }))
        .sort((a, b) => (a.nome < b.nome ? -1 : 1));
      out.caixas.push({
        ...caixa,
        status: "fechado",
        fechado_em: iso(fechadoEm),
        fechado_por: operadorId,
        contado_centavos: contado,
        esperado_centavos: esperado,
        diferenca_centavos: contado - esperado,
        deixado_centavos: deixado,
        observacao: contado < esperado - 500 ? "Faltou dinheiro; conferir com o operador" : null,
        resumo: {
          caixa_id: caixaId, numero: numCaixa, fundo, vendas: r.vendas, total_vendido: r.total, descontos: r.descontos,
          por_forma: r.porForma, suprimentos: r.sup, sangrias: r.sang, dinheiro_esperado: esperado,
          devolucoes: 0, canceladas: { vendas: r.canc.vendas, total: r.canc.total },
          recebimentos: { quantidade: r.rec.quantidade, total: r.rec.total, por_forma: r.rec.porForma },
          por_funcionario: porFuncionario, contado, diferenca: contado - esperado, deixado,
        },
      });
      fundo = deixado; // o próximo caixa abre com o que ficou na gaveta
    }
  }
  return { ...out, numVenda, numCaixa, numRecebimento };
}

// ── Passo 4: conferir com o banco ────────────────────────────────────────────
async function conferir(dono, dados) {
  const fechados = dados.caixas.filter((c) => c.status === "fechado");
  const amostra = [fechados[0], fechados[Math.floor(fechados.length / 2)], fechados.at(-1)].filter(Boolean);
  // O banco reordena as chaves dos objetos JSON: compara com as chaves em ordem.
  const ordenar = (v) =>
    Array.isArray(v) ? v.map(ordenar) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])])) : v;
  const norm = (pf) => JSON.stringify(ordenar([...pf].sort((a, b) => a.funcionario_id.localeCompare(b.funcionario_id))));
  for (const c of amostra) {
    const { data, error } = await dono.rpc("resumo_caixa", { p_caixa: c.id });
    if (error) throw error;
    const campos = ["vendas", "total_vendido", "descontos", "suprimentos", "sangrias", "dinheiro_esperado"];
    for (const k of campos) {
      if (Number(data[k]) !== c.resumo[k]) throw new Error(`Caixa ${c.numero}: ${k} no banco ${data[k]} ≠ gerado ${c.resumo[k]}`);
    }
    if (JSON.stringify(data.por_forma) !== JSON.stringify({ ...data.por_forma, ...c.resumo.por_forma })) {
      throw new Error(`Caixa ${c.numero}: totais por forma diferentes`);
    }
    if (norm(data.por_funcionario) !== norm(c.resumo.por_funcionario)) throw new Error(`Caixa ${c.numero}: acerto por funcionário diferente`);
    if (JSON.stringify(ordenar(data.canceladas)) !== JSON.stringify(ordenar(c.resumo.canceladas))) throw new Error(`Caixa ${c.numero}: vendas canceladas diferentes`);
    if (JSON.stringify(ordenar(data.recebimentos)) !== JSON.stringify(ordenar(c.resumo.recebimentos))) {
      throw new Error(`Caixa ${c.numero}: recebimentos de fiado diferentes`);
    }
  }
  return amostra.length;
}

/**
 * O painel de hoje confere com as vendas de hoje somadas caixa por caixa
 * (mesma regra do teste supabase/tests/painel.test.ts).
 */
/** Fiado como o dono vê na tela de clientes; exige os dois perfis em cada loja. */
async function conferirFiado(dono, lojaId, nome) {
  const { data, error } = await dono.rpc("listar_clientes", { p_loja: lojaId, p_situacao: "devendo", p_limite: 200, p_pagina: 0 });
  if (error) throw error;
  const devendo = data.linhas;
  const acima = devendo.filter((c) => c.limite != null && Number(c.saldo) > Number(c.limite)).length;
  const semPagar = devendo.filter((c) => !c.ultimo_pagamento || AGORA - Date.parse(c.ultimo_pagamento) > 30 * 864e5).length;
  if (!acima || !semPagar) throw new Error(`${nome}: a demo precisa de 1 cliente acima do limite e 1 sem pagar há 30+ dias (tem ${acima} e ${semPagar})`);
  return { devendo: devendo.length, total: devendo.reduce((t, c) => t + Number(c.saldo), 0), acima, semPagar };
}

async function conferirPainel(dono, lojaId) {
  const { data: p, error } = await dono.rpc("painel_hoje", { p_loja: lojaId });
  if (error) throw error;
  const inicioHoje = new Date(`${HOJE}T00:00:00-03:00`).toISOString();
  const { data: vendas, error: e2 } = await admin
    .from("vendas")
    .select("caixa_id, total_centavos")
    .eq("loja_id", lojaId)
    .eq("status", "concluida")
    .gte("created_at", inicioHoje)
    .limit(5000);
  if (e2) throw e2;
  const porCaixa = new Map();
  for (const v of vendas) porCaixa.set(v.caixa_id, (porCaixa.get(v.caixa_id) ?? 0) + v.total_centavos);
  const soma = [...porCaixa.values()].reduce((s, x) => s + x, 0);
  if (Number(p.total) !== soma) throw new Error(`Painel de hoje (${p.total}) não confere com a soma dos caixas (${soma})`);
  // o cartão "Caixas de hoje" soma exatamente o total do dia
  const somaCartao = p.caixas_hoje.reduce((s, c) => s + Number(c.total_hoje), 0);
  if (somaCartao !== soma) throw new Error(`Cartão "Caixas de hoje" (${somaCartao}) não confere com o vendido hoje (${soma})`);
  for (const c of p.caixas_hoje) {
    if (Number(c.total_hoje) !== (porCaixa.get(c.caixa_id) ?? 0)) throw new Error(`Caixa nº ${c.numero}: "hoje" no painel não confere`);
  }
  return { total: soma, vendas: vendas.length, esquecidos: p.caixas_hoje.filter((c) => c.dia_anterior).length };
}

async function gravar(lojaId, dados) {
  await inserir("caixas", dados.caixas, 500);
  await inserir("vendas", dados.vendas);
  await inserir("venda_itens", dados.itens);
  await inserir("venda_item_custos", dados.custos);
  await inserir("venda_pagamentos", dados.pagamentos);
  await inserir("caixa_movimentos", dados.movimentos);
  await inserir("recebimentos", dados.recebimentos);
  const contadores = [
    { loja_id: lojaId, chave: "venda", valor: dados.numVenda },
    { loja_id: lojaId, chave: "caixa", valor: dados.numCaixa },
    { loja_id: lojaId, chave: "recebimento", valor: dados.numRecebimento },
  ];
  trava?.conferirInsercao("contadores", contadores);
  const { error } = await admin.from("contadores").upsert(contadores);
  if (error) throw error;
}

const diaSP = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(t));
const diasEntre = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5);

/**
 * --hoje: fecha os caixas esquecidos abertos de dias anteriores (com a conta
 * conferindo) e gera os dias seguintes ao último dia com vendas, até agora.
 * Não apaga nada.
 */
async function completarHoje(dono, ids, lojaId, segmento) {
  const cfg = SEGMENTOS[segmento];
  const { data: abertos } = await admin.from("caixas").select("id, numero, aberto_em").eq("loja_id", lojaId).eq("status", "aberto");
  trava?.registrarCaixas(lojaId, abertos ?? []);
  let fechados = 0;
  for (const c of abertos ?? []) {
    if (diaSP(c.aberto_em) >= HOJE) {
      throw new Error(`${cfg.nome}: já há um caixa aberto hoje (nº ${c.numero}). Feche-o antes, ou rode "npm run db:demo" para recriar tudo.`);
    }
    const { data: resumo, error } = await dono.rpc("resumo_caixa", { p_caixa: c.id });
    if (error) throw error;
    const esperado = Number(resumo.dinheiro_esperado);
    const deixado = Math.min(cfg.fundo, esperado);
    // fecha no fim do turno daquele dia (8 h depois de abrir, no máximo 23:50)
    const fimDoDia = new Date(`${diaSP(c.aberto_em)}T23:50:00-03:00`).getTime();
    const fechadoEm = Math.min(Date.parse(c.aberto_em) + 8 * 36e5, fimDoDia);
    trava?.conferirAtualizacao("caixas", c.id);
    const { error: e2 } = await admin
      .from("caixas")
      .update({
        status: "fechado",
        fechado_em: iso(fechadoEm),
        fechado_por: ids.dono,
        contado_centavos: esperado,
        esperado_centavos: esperado,
        diferenca_centavos: 0,
        deixado_centavos: deixado,
        resumo: { ...resumo, contado: esperado, diferenca: 0, deixado },
      })
      .eq("id", c.id);
    if (e2) throw e2;
    fechados++;
  }

  const [{ data: ultVenda }, { data: ultCaixa }, { data: ultFechado }] = await Promise.all([
    admin.from("vendas").select("numero, created_at").eq("loja_id", lojaId).order("numero", { ascending: false }).limit(1).maybeSingle(),
    admin.from("caixas").select("numero").eq("loja_id", lojaId).order("numero", { ascending: false }).limit(1).maybeSingle(),
    admin
      .from("caixas")
      .select("deixado_centavos, contado_centavos")
      .eq("loja_id", lojaId)
      .eq("status", "fechado")
      .order("fechado_em", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const ultimoDia = ultVenda ? diaSP(ultVenda.created_at) : null;
  const desde = ultimoDia ? diasEntre(ultimoDia, HOJE) - 1 : 0;
  if (desde < 0) return { loja: cfg.nome, fechados, vendas: 0, caixas: 0, total: 0, conferidos: 0, nota: "já estava em dia" };

  const loja = await carregarLoja(lojaId, segmento);
  const [{ data: ultRec }, { data: contas, error: e3 }] = await Promise.all([
    admin.from("recebimentos").select("numero").eq("loja_id", lojaId).order("numero", { ascending: false }).limit(1).maybeSingle(),
    dono.rpc("listar_clientes", { p_loja: lojaId, p_situacao: "todos", p_limite: 200, p_pagina: 0 }),
  ]);
  if (e3) throw e3;
  const dados = gerarLoja(loja, ids, {
    desde,
    numVenda: ultVenda?.numero ?? 0,
    numCaixa: ultCaixa?.numero ?? 0,
    numRecebimento: ultRec?.numero ?? 0,
    deve: contas.linhas.map((c) => [c.id, Number(c.saldo)]),
    fundo: ultFechado ? (ultFechado.deixado_centavos ?? ultFechado.contado_centavos) : cfg.fundo,
  });
  await gravar(lojaId, dados);
  const conferidos = await conferir(dono, dados);
  const total = dados.vendas.reduce((s, v) => s + v.total_centavos, 0);
  return { loja: cfg.nome, fechados, vendas: dados.vendas.length, caixas: dados.caixas.length, total, conferidos };
}

// ── Execução ─────────────────────────────────────────────────────────────────
const SO_HOJE = process.argv.includes("--hoje");
const inicio = Date.now();
const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
console.log(`Lojas de demonstração · ${SO_HOJE ? "completando até agora" : `${DIAS} dias`} · ${HOJE} · ${new globalThis.URL(URL).host}`);

let ids;
if (SO_HOJE) {
  const [d, o] = await Promise.all([acharUsuario(DONO.email), acharUsuario(OPERADOR.email)]);
  if (!d || !o) {
    console.error("A demo ainda não existe. Rode primeiro: npm run db:demo");
    process.exit(1);
  }
  ids = { dono: d.id, operador: o.id };
  semente = Number(HOJE.replace(/-/g, "")) + Math.floor(AGORA / 6e4); // dias novos, vendas novas
} else {
  await apagarDemo();
  ids = { dono: await criarUsuario(DONO), operador: await criarUsuario(OPERADOR) };
}
const dono = createClient(URL, PUBLICA, { auth: { persistSession: false } });
{
  const { error } = await dono.auth.signInWithPassword({ email: DONO.email, password: SENHA });
  if (error) throw error;
}

const { data: lojasExistentes } = SO_HOJE ? await admin.from("lojas").select("id, segmento, nome, demo").eq("criada_por", ids.dono) : { data: [] };

// Produção: confere as 3 lojas de demonstração ANTES de mexer em qualquer coisa.
if (PRODUCAO) {
  try {
    const { data: membros, error } = await admin.from("membros").select("loja_id, user_id").in("loja_id", (lojasExistentes ?? []).map((l) => l.id));
    if (error) throw error;
    const email = { [ids.dono]: DONO.email, [ids.operador]: OPERADOR.email };
    if (JSON.stringify([DONO.email, OPERADOR.email]) !== JSON.stringify(CONTAS_DEMO)) throw new Error("Contas de demonstração diferentes da trava.");
    trava = criarTravaDemo(
      (lojasExistentes ?? []).map((l) => ({ ...l, membros: membros.filter((m) => m.loja_id === l.id).map((m) => email[m.user_id] ?? "conta de fora") })),
    );
    console.log(`  trava conferida: só ${lojasExistentes.map((l) => l.nome).join(", ")} serão alteradas`);
    if (process.argv.includes("--so-conferir")) {
      console.log("  --so-conferir: nada foi alterado.");
      process.exit(0);
    }
  } catch (e) {
    console.error(`\n✖ Trava da demonstração: ${e.message}\n  Nada foi alterado.\n`);
    process.exit(1);
  }
}

// --hoje: confere TODAS as lojas antes de mexer em qualquer uma. Um caixa aberto
// hoje (de alguém testando) impede gerar o dia; nesse caso nada é alterado.
if (SO_HOJE && lojasExistentes.length) {
  const { data: abertosHoje } = await admin
    .from("caixas")
    .select("numero, loja_id, aberto_em")
    .in("loja_id", lojasExistentes.map((l) => l.id))
    .eq("status", "aberto")
    .gte("aberto_em", new Date(`${HOJE}T00:00:00-03:00`).toISOString());
  if (abertosHoje?.length) {
    console.error("Nada foi alterado. Há caixa aberto hoje na demo:");
    for (const c of abertosHoje) console.error(`  ${lojasExistentes.find((l) => l.id === c.loja_id).nome}: caixa nº ${c.numero}`);
    console.error('Feche esses caixas pela tela (Caixa → Fechar caixa) e rode de novo, ou rode "npm run db:demo" para recriar tudo.');
    process.exit(1);
  }
}

const resultados = await Promise.all(
  Object.keys(SEGMENTOS).map(async (segmento) => {
    let r;
    let lojaId;
    if (SO_HOJE) {
      lojaId = lojasExistentes.find((l) => l.segmento === segmento)?.id;
      if (!lojaId) return { loja: SEGMENTOS[segmento].nome, nota: "não encontrada (rode npm run db:demo)" };
      r = await completarHoje(dono, ids, lojaId, segmento);
    } else {
      const loja = await prepararLoja(dono, segmento, ids);
      lojaId = loja.lojaId;
      const dados = gerarLoja(loja, ids);
      await gravar(lojaId, dados);
      const total = dados.vendas.reduce((s, v) => s + v.total_centavos, 0);
      r = { loja: loja.cfg.nome, vendas: dados.vendas.length, caixas: dados.caixas.length, total, conferidos: await conferir(dono, dados) };
    }
    return { ...r, painel: await conferirPainel(dono, lojaId), fiado: await conferirFiado(dono, lojaId, SEGMENTOS[segmento].nome) };
  }),
);

for (const r of resultados) {
  if (!r.painel) {
    console.log(`  ! ${r.loja}: ${r.nota}`);
    continue;
  }
  const partes = [
    r.fechados ? `${r.fechados} caixa(s) esquecido(s) fechado(s)` : null,
    r.nota ?? `${r.vendas.toLocaleString("pt-BR")} vendas novas, ${r.caixas} caixas, ${brl(r.total)}`,
    r.conferidos ? `${r.conferidos} caixas conferidos com o banco` : null,
    `hoje: ${r.painel.vendas} vendas, ${brl(r.painel.total)} (painel confere com os caixas)`,
    `fiado: ${r.fiado.devendo} devendo, ${brl(r.fiado.total)}, ${r.fiado.acima} acima do limite, ${r.fiado.semPagar} sem pagar há 30+ dias`,
  ].filter(Boolean);
  console.log(`  ✓ ${r.loja}: ${partes.join(" · ")}`);
}
console.log(`\nPronto em ${Math.round((Date.now() - inicio) / 1000)} s.`);
console.log(`  Dono:     ${DONO.email}`);
console.log(`  Operador: ${OPERADOR.email}`);
console.log(`  Senha dos dois: ${SENHA}`);
