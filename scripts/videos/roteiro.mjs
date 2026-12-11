/**
 * Roteiro do vídeo de apresentação (visão do dono da loja).
 *
 * Cada capítulo vira um MP4 em videos/capitulos. As falas viram legenda e
 * narração; mantenha frases curtas e simples. Mudou o sistema? Ajuste aqui e
 * rode "npm run videos" (ou "npm run videos -- --so=venda" para um capítulo).
 */

/** Loja e conta de demonstração usadas na gravação (projeto de testes). */
export const DEMO = {
  loja: "Mercadinho Bom Dia",
  email: "demo@balcao.test",
  senha: "demo-balcao-2026",
  produtoNovo: "Biscoito recheado chocolate 130 g",
  produtosComCodigo: ["Leite integral 1 L", "Refrigerante cola 2 L", "Feijão carioca 1 kg", "Macarrão espaguete 500 g"],
};

const COR = "#cf4a0b";

// ── Telas de abertura e encerramento (feitas no próprio navegador) ──────────
const ICONES = {
  loja: '<path d="M3 9.5 4.5 4h15L21 9.5M3 9.5h18M3 9.5c0 1.4 1.1 2.5 2.5 2.5S8 10.9 8 9.5c0 1.4 1.1 2.5 2.5 2.5S13 10.9 13 9.5c0 1.4 1.1 2.5 2.5 2.5S18 10.9 18 9.5c0 1.4 1.1 2.5 2.5 2.5M5 12v8h14v-8M10 20v-5h4v5"/>',
  posto: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3"/>',
  caminhao: '<path d="M2 6h11v10H2zM13 9h4l4 4v3h-8M6.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM17.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/>',
  zap: '<path d="M3.5 20.5 5 16a8.5 8.5 0 1 1 3 3Z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.3-1.4-2-1-1 .8a4 4 0 0 1-2.2-2.2l.8-1-1-2Z"/>',
};
const icone = (nome, tam = 56) =>
  `<svg width="${tam}" height="${tam}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONES[nome]}</svg>`;

const BASE_SLIDE = `
  * { box-sizing: border-box; margin: 0; }
  html, body { width: 100%; height: 100%; }
  body { font-family: "Segoe UI", system-ui, sans-serif; background: radial-gradient(1200px 700px at 20% 10%, #fff3ea, #fbe3d3 45%, #f4cfb6);
    color: #1c1917; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 36px; overflow: hidden; }
  .marca { display: flex; align-items: center; gap: 22px; }
  .selo { width: 96px; height: 96px; border-radius: 26px; background: ${COR}; color: #fff; display: grid; place-items: center;
    box-shadow: 0 18px 40px -12px rgba(207,74,11,.55); }
  h1 { font-size: 104px; font-weight: 800; letter-spacing: -3px; }
  h1 span { color: ${COR}; }
  .sub { font-size: 40px; color: #57534e; font-weight: 500; text-align: center; }
  .surge { opacity: 0; transform: translateY(18px); transition: opacity .7s ease, transform .7s ease; }
  .surge.on { opacity: 1; transform: none; }
`;

function htmlAbertura() {
  const cartao = (ic, titulo, desc) => `
    <div class="cartao surge">
      <div class="ic">${icone(ic, 60)}</div>
      <div class="t">${titulo}</div>
      <div class="d">${desc}</div>
    </div>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${BASE_SLIDE}
    .cartoes { display: flex; gap: 32px; }
    .cartao { width: 380px; background: #fff; border-radius: 28px; padding: 34px 32px; box-shadow: 0 20px 50px -24px rgba(60,30,10,.35);
      display: flex; flex-direction: column; gap: 10px; }
    .cartao .ic { width: 92px; height: 92px; border-radius: 22px; background: #fde7d8; color: ${COR}; display: grid; place-items: center; margin-bottom: 8px; }
    .cartao .t { font-size: 36px; font-weight: 700; }
    .cartao .d { font-size: 25px; color: #57534e; line-height: 1.3; }
    .rodape { font-size: 30px; color: #44403c; font-weight: 600; }
  </style></head><body>
    <div class="marca surge" id="marca"><div class="selo">${icone("loja", 58)}</div><h1>Balcão <span>PDV</span></h1></div>
    <div class="sub surge" id="sub">Caixa e gestão para o pequeno e médio comércio</div>
    <div class="cartoes" id="cartoes">
      ${cartao("loja", "Comércio", "Mercadinho, padaria, loja de bairro")}
      ${cartao("posto", "Posto", "Combustível, frentistas e conveniência")}
      ${cartao("caminhao", "Distribuidora", "Bebidas, gelo e entregas")}
    </div>
    <div class="rodape surge" id="rodape">No computador, no tablet e no celular</div>
  </body></html>`;
}

function htmlEncerramento(whatsapp) {
  const numero = whatsapp
    ? whatsapp.replace(/^55/, "").replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3")
    : null;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${BASE_SLIDE}
    .zap { display: flex; align-items: center; gap: 26px; background: #1f9d55; color: #fff; padding: 30px 52px; border-radius: 999px;
      box-shadow: 0 22px 50px -20px rgba(16,110,60,.6); }
    .zap .tx { display: flex; flex-direction: column; }
    .zap .a { font-size: 34px; font-weight: 600; opacity: .95; }
    .zap .n { font-size: 58px; font-weight: 800; letter-spacing: 1px; }
  </style></head><body>
    <div class="marca surge on"><div class="selo">${icone("loja", 58)}</div><h1>Balcão <span>PDV</span></h1></div>
    <div class="sub surge" id="sub">Coloque a sua loja para vender com mais controle</div>
    <div class="zap surge" id="zap">${icone("zap", 80)}<div class="tx"><span class="a">Fale com a gente pelo WhatsApp</span>${
      numero ? `<span class="n">${numero}</span>` : ""
    }</div></div>
  </body></html>`;
}

const surgir = (page, seletor) => page.evaluate((s) => document.querySelectorAll(s).forEach((e) => e.classList.add("on")), seletor);

// ── Ajudantes das telas ─────────────────────────────────────────────────────
const carrinho = (p) => p.getByRole("complementary", { name: "Carrinho" });
const busca = (p) => p.getByLabel("Buscar produto ou ler código de barras");
const cartaoPainel = (p, rotulo) => p.getByText(rotulo, { exact: true }).filter({ visible: true }).first();

/** Leitor de código de barras: as teclas chegam em rajada na busca, como no leitor USB. */
async function leitor(page, codigo) {
  await busca(page).focus();
  await page.keyboard.type(codigo, { delay: 8 });
  await page.keyboard.press("Enter");
}

function ean13(base12) {
  const soma = [...base12].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
  return base12 + ((10 - (soma % 10)) % 10);
}

// ── Capítulos ───────────────────────────────────────────────────────────────
const PAINEL = async ({ page }) => {
  await page.goto("/painel", { waitUntil: "domcontentloaded" });
  await cartaoPainel(page, "Vendido hoje").waitFor();
};

export const CAPITULOS = [
  {
    id: "abertura",
    titulo: "Conheça o Balcão PDV",
    semLogin: true,
    falas: {
      a: "Este é o Balcão PDV, o sistema de caixa para o pequeno e médio comércio.",
      b: "Serve para mercadinho, posto de combustível e distribuidora de bebidas.",
      c: "Funciona no computador, no tablet e no celular. Veja o dia a dia do dono da loja.",
    },
    async preparar({ page }) {
      await page.setContent(htmlAbertura());
      await page.mouse.move(-50, -50);
    },
    async rodar(a, f = this.falas) {
      await surgir(a.page, "#marca");
      await a.falar(f.a, () => surgir(a.page, "#sub"));
      await a.falar(f.b, async () => {
        for (const n of [1, 2, 3]) {
          await surgir(a.page, `#cartoes .cartao:nth-child(${n})`);
          await a.pausa(700);
        }
      });
      await a.falar(f.c, () => surgir(a.page, "#rodape"));
    },
  },

  {
    id: "entrar",
    titulo: "Entrar no sistema",
    semLogin: true,
    falas: {
      a: "O dono entra com o e-mail e a senha.",
      b: "Cada pessoa da equipe tem o seu próprio acesso.",
    },
    async preparar({ page }) {
      await page.goto("/entrar");
    },
    async rodar(a, f = this.falas) {
      const p = a.page;
      await a.falar(f.a, async () => {
        await a.digitar(p.getByLabel("E-mail"), DEMO.email, { atraso: 45 });
        await a.digitar(p.getByLabel("Senha", { exact: true }), DEMO.senha, { atraso: 45 });
      });
      await a.falar(f.b, async () => {
        await a.clicar(p.getByRole("button", { name: "Entrar" }));
        await p.waitForURL(/\/painel/, { timeout: 60_000 });
        await cartaoPainel(p, "Vendido hoje").waitFor();
      });
    },
  },

  {
    id: "painel",
    titulo: "Painel: o resumo do dia",
    falas: {
      a: "O painel mostra o resumo do dia: quanto a loja vendeu, quantas vendas fez e o ticket médio.",
      b: "Mais abaixo ficam os caixas do dia, as últimas vendas e o que está a prazo em aberto.",
    },
    preparar: PAINEL,
    async rodar(a, f = this.falas) {
      const p = a.page;
      await a.falar(f.a, async () => {
        await a.pausa(500);
        for (const r of ["Vendido hoje", "Vendas", "Ticket médio"]) {
          await a.apontar(cartaoPainel(p, r));
          await a.pausa(500);
        }
      });
      await a.falar(f.b, async () => {
        await a.apontar(p.getByText("Caixas de hoje").filter({ visible: true }).first());
        await a.pausa(400);
        await a.apontar(cartaoPainel(p, "A prazo em aberto"));
      });
    },
  },

  {
    id: "abrir-caixa",
    titulo: "Abrir o caixa",
    falas: {
      a: "Para vender, abra o caixa em Vender.",
      b: "Informe o dinheiro de troco que está na gaveta. Aqui, cem reais.",
      c: "Pronto: o caixa está aberto.",
    },
    preparar: PAINEL,
    async rodar(a, f = this.falas) {
      const p = a.page;
      await a.falar(f.a, async () => {
        await a.menu("Vender");
        await p.getByRole("heading", { name: "Caixa fechado" }).waitFor();
      });
      await a.falar(f.b, () => a.valor(p.getByLabel("Fundo de troco"), 10000));
      await a.falar(f.c, async () => {
        await a.clicar(p.getByRole("button", { name: "Abrir caixa" }));
        await busca(p).waitFor();
      });
    },
  },

  {
    id: "venda",
    titulo: "Fazer uma venda",
    falas: {
      a: "Digite o nome do produto na busca e aperte Enter.",
      b: "Com o leitor de código de barras, o produto entra sozinho.",
      c: "Os botões de mais e de menos mudam a quantidade.",
      d: "Produto vendido por quilo pede o peso na hora.",
      e: "Para dar desconto, clique em Desconto. Aqui, dois reais.",
      f: "Para receber, clique em Finalizar venda, ou aperte F4.",
      g: "Uma parte no Pix: escolha Pix, clique em Dividir o pagamento, digite o valor e adicione.",
      h: "O resto em dinheiro: toque na nota que o cliente entregou e o troco aparece grande.",
      i: "Finalize, ou aperte Enter. A venda fica registrada e o caixa já está pronto para o próximo cliente.",
    },
    async preparar({ page }) {
      await page.goto("/vender");
      await busca(page).waitFor();
    },
    async rodar(a, f = this.falas) {
      const p = a.page;
      const c = carrinho(p);
      await a.falar(f.a, async () => {
        await a.digitar(busca(p), "arroz", { atraso: 110 });
        await a.pausa(300);
        await p.keyboard.press("Enter");
        await c.getByText(/Arroz/).first().waitFor();
      });
      await a.falar(f.b, async () => {
        await a.pausa(500);
        await leitor(p, a.dados.produtoCodigo.codigo);
        await c.getByText(a.dados.produtoCodigo.nome).waitFor();
      });
      await a.falar(f.c, async () => {
        const linha = c.getByRole("listitem").filter({ hasText: a.dados.produtoCodigo.nome });
        await a.clicar(linha.getByRole("button", { name: "Aumentar" }), { depois: 350 });
        await a.clicar(linha.getByRole("button", { name: "Aumentar" }), { depois: 250 });
      });
      await a.falar(f.d, async () => {
        await a.clicar(p.getByRole("button", { name: /Banana prata/ }).first());
        await a.digitar(p.getByLabel("Peso (kg)"), "1,250", { atraso: 110 });
        await a.clicar(p.getByRole("button", { name: "Adicionar" }));
        await c.getByText("Banana prata").waitFor();
      });
      await a.falar(f.e, async () => {
        await a.clicar(c.getByRole("button", { name: "Desconto" }));
        await a.valor(p.getByLabel("Valor do desconto"), 200);
        await a.clicar(p.getByRole("dialog").getByRole("button", { name: "Aplicar" }));
      });
      await a.falar(f.f, async () => {
        await a.clicar(c.getByRole("button", { name: /Finalizar venda/ }));
        await p.getByRole("heading", { name: "Pagamento" }).waitFor();
      });
      const dlg = p.getByRole("dialog");
      await a.falar(f.g, async () => {
        await a.clicar(dlg.getByRole("radio", { name: "Pix" }));
        await a.clicar(dlg.getByRole("button", { name: /Dividir o pagamento/ }));
        await a.valor(dlg.getByLabel(/Valor em pix/i), 2000);
        await a.clicar(dlg.getByRole("button", { name: "Adicionar parte" }));
      });
      await a.falar(f.h, async () => {
        await a.clicar(dlg.getByRole("radio", { name: "Dinheiro" }));
        await a.clicar(dlg.getByRole("group", { name: "Notas recebidas" }).getByRole("button", { name: /R\$\s100$/ }));
        await a.apontar(dlg.getByRole("status").filter({ hasText: "Troco" }));
      });
      await a.falar(f.i, async () => {
        await a.clicar(dlg.getByRole("button", { name: /Finalizar venda/ }));
        await p.getByRole("heading", { name: /^Venda nº \d+ finalizada/ }).waitFor();
        await a.pausa(1500);
        await a.clicar(p.getByRole("button", { name: "Nova venda" }));
      });
    },
  },

  {
    id: "fiado",
    titulo: "Venda fiado e receber o fiado",
    falas: {
      b: "Para vender fiado, coloque os produtos e escolha o cliente.",
      c: "Na hora de pagar, escolha A prazo. O sistema confere o limite do cliente.",
      d: "A compra fica anotada na conta do cliente.",
      e: "Quando ele vier pagar, abra Clientes e veja quem está devendo.",
      f: "Na conta do cliente, clique em Receber e informe a forma e o valor.",
      g: "Pode receber tudo ou só uma parte. A dívida diminui na hora.",
    },
    async preparar({ page }) {
      await page.goto("/vender");
      await busca(page).waitFor();
    },
    async rodar(a, f = this.falas) {
      const p = a.page;
      const c = carrinho(p);
      const dlg = p.getByRole("dialog");
      await a.falar(f.b, async () => {
        await a.digitar(busca(p), "café", { atraso: 110 });
        await p.keyboard.press("Enter");
        await c.getByText(/Café/).first().waitFor();
        await a.clicar(c.getByRole("button", { name: "Cliente" }));
        await a.digitar(p.getByLabel("Buscar cliente"), "Maria", { atraso: 110 });
        await a.clicar(dlg.getByRole("button", { name: /Maria Aparecida Souza/ }));
      });
      await a.falar(f.c, async () => {
        await a.clicar(c.getByRole("button", { name: /Finalizar venda/ }));
        await a.clicar(dlg.getByRole("radio", { name: "A prazo" }));
        await a.apontar(dlg.getByText(/Já deve/).first());
      });
      await a.falar(f.d, async () => {
        await a.clicar(dlg.getByRole("button", { name: /Finalizar venda/ }));
        await p.getByRole("heading", { name: /^Venda nº \d+ finalizada/ }).waitFor();
        await a.pausa(900);
        await a.clicar(p.getByRole("button", { name: "Nova venda" }));
      });
      await a.falar(f.e, async () => {
        await a.menu("Clientes");
        await a.clicar(p.getByRole("radio", { name: "Devendo" }));
      });
      await a.falar(f.f, async () => {
        await a.clicar(p.getByRole("link", { name: /^Cliente Maria Aparecida Souza/ }));
        await p.getByRole("heading", { name: "Maria Aparecida Souza" }).waitFor();
        await a.clicar(p.getByRole("button", { name: "Receber" }));
        await a.clicar(dlg.getByRole("radio", { name: "Pix" }));
      });
      await a.falar(f.g, async () => {
        await a.valor(dlg.getByLabel("Valor pago"), 2000);
        await a.clicar(dlg.getByRole("button", { name: /^Confirmar/ }));
        await dlg.getByLabel("Comprovante de pagamento").waitFor();
        await a.pausa(900);
        await a.clicar(dlg.getByRole("button", { name: "Concluir" }));
      });
    },
  },

  {
    id: "fechar-caixa",
    titulo: "Sangria e fechar o caixa",
    falas: {
      a: "A tela do Caixa mostra tudo o que entrou, por forma de pagamento.",
      b: "Gaveta cheia? Faça uma sangria: informe o valor e o motivo.",
      c: "No fim do turno, clique em Fechar caixa e digite o dinheiro contado.",
      d: "O sistema mostra na hora se sobrou ou faltou, e gera o resumo do caixa.",
    },
    preparar: PAINEL,
    async rodar(a, f = this.falas) {
      const p = a.page;
      const dlg = p.getByRole("dialog");
      await a.falar(f.a, async () => {
        await a.menu("Caixa");
        await p.getByRole("heading", { name: "Caixa aberto" }).waitFor();
        await a.apontar(p.getByText("Por forma de pagamento").first());
      });
      await a.falar(f.b, async () => {
        await a.clicar(p.getByRole("button", { name: "Sangria" }));
        await a.valor(dlg.getByLabel("Valor"), 5000);
        await a.digitar(dlg.getByLabel("Motivo"), "Depósito no banco", { atraso: 50 });
        await a.clicar(dlg.getByRole("button", { name: "Registrar sangria" }));
        await dlg.waitFor({ state: "hidden" });
      });
      await a.falar(f.c, async () => {
        await a.clicar(p.getByRole("button", { name: "Fechar caixa" }));
        await a.valor(dlg.getByLabel("Dinheiro contado na gaveta"), (await a.esperadoNaGaveta()) - 50);
      });
      await a.falar(f.d, async () => {
        await a.apontar(dlg.getByText("Diferença", { exact: true }).first());
        await a.pausa(500);
        await a.clicar(dlg.getByRole("button", { name: "Fechar caixa" }));
        await dlg.getByRole("button", { name: "Concluir" }).waitFor();
        await a.pausa(1200);
        await a.clicar(dlg.getByRole("button", { name: "Concluir" }));
      });
    },
  },

  {
    id: "produtos",
    titulo: "Cadastrar produto e entrada de estoque",
    falas: {
      a: "Em Produtos fica o catálogo, com preço, custo e estoque.",
      b: "Para cadastrar, clique em Novo produto e preencha os dados.",
      c: "Chegou mercadoria do fornecedor? Registre a entrada.",
      d: "O estoque sobe e o custo médio é calculado sozinho.",
    },
    preparar: PAINEL,
    async rodar(a, f = this.falas) {
      const p = a.page;
      const nome = DEMO.produtoNovo;
      const dlg = p.getByRole("dialog");
      await a.falar(f.a, async () => {
        await a.menu("Produtos");
        await p.getByRole("button", { name: "Novo produto" }).waitFor();
      });
      await a.falar(f.b, async () => {
        await a.clicar(p.getByRole("button", { name: "Novo produto" }));
        await a.digitar(dlg.getByLabel("Nome", { exact: true }), nome, { atraso: 35 });
        await a.valor(dlg.getByLabel("Preço de venda"), 399);
        await a.valor(dlg.getByLabel("Custo", { exact: true }), 235);
        await a.digitar(dlg.getByLabel("Código de barras"), ean13(`78960${String(Date.now()).slice(-7)}`), { atraso: 30 });
        await a.clicar(dlg.getByRole("button", { name: "Cadastrar produto" }));
        await dlg.waitFor({ state: "hidden" });
      });
      await a.falar(f.c, async () => {
        await a.clicar(p.getByRole("button", { name: `Ações de ${nome}` }));
        await a.clicar(p.getByRole("menuitem", { name: "Entrada de mercadoria" }));
        await a.digitar(dlg.getByLabel("Quantidade que chegou"), "48", { atraso: 110 });
        await a.valor(dlg.getByLabel("Valor pago (total)"), 11040);
      });
      await a.falar(f.d, async () => {
        await a.clicar(dlg.getByRole("button", { name: "Registrar entrada" }));
        await dlg.waitFor({ state: "hidden" });
        await a.apontar(p.getByRole("row", { name: new RegExp(nome) }));
      });
    },
  },

  {
    id: "clientes",
    titulo: "Clientes",
    falas: {
      a: "Em Clientes você vê quem deve, quanto e há quanto tempo.",
      b: "Quem está atrasado tem um botão para cobrar pelo WhatsApp.",
      c: "E cada cliente tem o extrato de compras e pagamentos.",
    },
    preparar: PAINEL,
    async rodar(a, f = this.falas) {
      const p = a.page;
      await a.falar(f.a, async () => {
        await a.menu("Clientes");
        await p.getByRole("radio", { name: "Devendo" }).waitFor();
      });
      await a.falar(f.b, async () => {
        await a.clicar(p.getByRole("radio", { name: "30+ dias sem pagar" }));
        await a.apontar(p.getByRole("link", { name: /pelo WhatsApp/ }).first());
      });
      await a.falar(f.c, async () => {
        await a.clicar(p.getByRole("link", { name: /^Cliente / }).first());
        await p.getByRole("list", { name: "Extrato" }).waitFor();
        await a.rolar(260, 1000);
      });
    },
  },

  {
    id: "relatorios",
    titulo: "Relatórios do mês",
    falas: {
      a: "Em Relatórios está o resultado do mês: o total vendido, as vendas, o ticket médio e o lucro bruto.",
      b: "Os gráficos e as tabelas mostram as vendas de cada dia, os produtos que mais vendem e cada operador.",
      c: "Tudo pode ser baixado em planilha.",
    },
    preparar: PAINEL,
    async rodar(a, f = this.falas) {
      const p = a.page;
      const resumo = p.getByRole("region", { name: "Resumo do mês" }).filter({ visible: true });
      await a.falar(f.a, async () => {
        await a.menu("Relatórios");
        await p.getByRole("heading", { name: /^Relatório de / }).waitFor();
        for (const r of ["Vendido no mês", "Vendas", "Ticket médio", "Lucro bruto"]) {
          await a.apontar(resumo.getByText(r, { exact: true }));
          await a.pausa(200);
        }
      });
      await a.falar(f.b, async () => {
        await a.rolar(560, 1800);
        await a.rolarAte(p.getByRole("table", { name: "Os 10 produtos que mais venderam em reais" }), 1600);
        await a.rolarAte(p.getByRole("table", { name: "Vendas por operador de caixa" }), 1200);
      });
      await a.falar(f.c, async () => {
        await a.rolar(-8000, 1200);
        await a.apontar(p.getByRole("link", { name: "Planilha" }));
      });
    },
  },

  {
    id: "equipe",
    titulo: "Equipe e permissões",
    falas: {
      a: "Em Configurações você cuida da equipe. A tabela mostra o que cada papel pode fazer.",
      b: "Para chamar alguém, clique em Convidar pessoa, escolha o papel e preencha o nome e o WhatsApp.",
      c: "O convite vai pelo WhatsApp, e a pessoa já pode entrar.",
    },
    preparar: PAINEL,
    async rodar(a, f = this.falas) {
      const p = a.page;
      const dlg = p.getByRole("dialog");
      await a.falar(f.a, async () => {
        await a.clicar(p.getByRole("link", { name: "Configurações", exact: true }).first());
        await p.getByRole("heading", { name: "O que cada papel pode fazer" }).waitFor();
        await a.rolarAte(p.getByRole("table", { name: "O que cada papel pode fazer" }), 1400);
      });
      await a.falar(f.b, async () => {
        await a.clicar(p.getByRole("button", { name: "Convidar pessoa" }));
        await a.clicar(dlg.getByRole("radio", { name: /Operador/ }));
        await a.digitar(dlg.getByLabel(/Nome da pessoa/), "Bruna Martins", { atraso: 50 });
        await a.digitar(dlg.getByLabel(/WhatsApp da pessoa/), "11987650099", { atraso: 50 });
      });
      await a.falar(f.c, async () => {
        await a.clicar(dlg.getByRole("button", { name: "Criar link do convite" }));
        await dlg.getByRole("heading", { name: "Convite pronto" }).waitFor();
        await a.apontar(dlg.getByRole("link", { name: "Enviar pelo WhatsApp" }));
        await a.pausa(700);
        await a.clicar(dlg.getByRole("button", { name: "Concluir" }));
      });
    },
  },

  {
    id: "celular",
    titulo: "No celular",
    celular: true,
    falas: {
      a: "No celular funciona do mesmo jeito, sem instalar nada.",
      b: "O dono acompanha as vendas da loja de qualquer lugar.",
    },
    preparar: PAINEL,
    async rodar(a, f = this.falas) {
      const p = a.page;
      await a.falar(f.a, async () => {
        await a.pausa(600);
        await p.evaluate(() => window.scrollTo({ top: 700, behavior: "smooth" }));
        await a.pausa(1500);
        await p.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
      });
      await a.falar(f.b, async () => {
        await a.clicar(p.getByRole("link", { name: "Vendas", exact: true }).filter({ visible: true }).first());
        await p.waitForURL(/\/vendas/);
        await p.getByRole("heading", { level: 1 }).filter({ hasText: "Vendas" }).waitFor();
        await p.waitForLoadState("networkidle").catch(() => {});
        await a.pausa(700);
        await p.evaluate(() => window.scrollTo({ top: 500, behavior: "smooth" }));
      });
    },
  },

  {
    id: "assinatura",
    titulo: "Minha assinatura",
    falas: {
      a: "Em Minha assinatura ficam o seu plano e as mensalidades.",
      b: "Dá para pagar por Pix, boleto ou cartão, sem sair do sistema.",
    },
    preparar: PAINEL,
    async rodar(a, f = this.falas) {
      const p = a.page;
      await a.falar(f.a, async () => {
        const link = p.getByRole("link", { name: "Minha assinatura" }).filter({ visible: true });
        if (await link.count()) await a.clicar(link.first());
        else await p.goto("/assinatura");
        await p.getByRole("heading", { name: "Minha assinatura" }).waitFor();
      });
      await a.falar(f.b, async () => {
        await a.apontar(p.getByRole("button", { name: /Pagar/ }).first());
        await a.pausa(600);
        await a.rolar(400, 1400);
      });
    },
  },

  {
    id: "encerramento",
    titulo: "Fale com a gente",
    semLogin: true,
    falas: {
      a: "Fale com a gente pelo WhatsApp e coloque o Balcão PDV para trabalhar na sua loja.",
    },
    async preparar({ page, dados }) {
      await page.setContent(htmlEncerramento(dados.whatsapp));
      await page.mouse.move(-50, -50);
    },
    async rodar(a, f = this.falas) {
      await a.falar(f.a, async () => {
        await surgir(a.page, "#sub");
        await a.pausa(700);
        await surgir(a.page, "#zap");
      });
      await a.pausa(1500);
    },
  },
];
