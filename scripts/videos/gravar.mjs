/**
 * npm run videos → grava o vídeo de apresentação do Balcão PDV (visão do dono da loja).
 *
 * Roda SEMPRE no projeto de TESTES (.env.teste.local); a produção é recusada.
 *
 * O que faz:
 *  1. recria as lojas de demonstração no projeto de testes (dados frescos de hoje);
 *  2. compila e sobe o sistema numa porta só dele (3300);
 *  3. gera a narração em português (voz neural pt-BR, grátis) e guarda em cache;
 *  4. grava cada capítulo no Chromium em 1920x1080, com cursor, círculo nos
 *     cliques e legendas na faixa de baixo;
 *  5. monta um MP4 por capítulo (videos/capitulos) e o vídeo completo (videos/).
 *
 * Opções:
 *   --sem-demo        não recria as lojas de demonstração (usa os dados como estão)
 *   --url=<endereço>  usa um sistema já rodando com o projeto de testes (não compila)
 *   --so=a,b          regrava só esses capítulos e remonta o vídeo completo
 *   --sem-voz         só legendas, sem narração
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import ffmpeg from "ffmpeg-static";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { exigirBancoDeTeste } from "../../src/lib/banco-protegido.mjs";
import { CAPITULOS, DEMO } from "./roteiro.mjs";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
process.chdir(RAIZ);

// ── Opções ──────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const opcao = (nome) => args.find((a) => a.startsWith(`--${nome}=`))?.split("=").slice(1).join("=");
const SEM_DEMO = args.includes("--sem-demo");
const SEM_VOZ = args.includes("--sem-voz");
const URL_PRONTA = opcao("url");
const SO = opcao("so")?.split(",").map((s) => s.trim()).filter(Boolean);

// ── Medidas ─────────────────────────────────────────────────────────────────
const LARGURA = 1920;
const ALTURA = 1080;
const FAIXA = 150; // faixa das legendas, embaixo
const ALTURA_APP = ALTURA - FAIXA;
const FPS = 25;
const VOZ = "pt-BR-FranciscaNeural";
const PORTA = 3300;

const PASTA = path.join(RAIZ, "videos");
const PASTA_CAPS = path.join(PASTA, "capitulos");
const CACHE_VOZ = path.join(PASTA, ".cache", "voz");
const TRABALHO = path.join(PASTA, ".trabalho");
const FONTE = "C:/Windows/Fonts/segoeuib.ttf";
const VIDEO_COMPLETO = path.join(PASTA, "balcao-pdv-apresentacao.mp4");

function parar(msg) {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
}

// ── Banco: só o projeto de testes ───────────────────────────────────────────
if (!existsSync(".env.teste.local")) parar("Falta o arquivo .env.teste.local (chaves do projeto de TESTES).");
process.loadEnvFile(".env.teste.local");
const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPA_PUBLICA = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SUPA_SECRETA = process.env.SUPABASE_SECRET_KEY;
try {
  exigirBancoDeTeste(SUPA_URL, "A gravação dos vídeos");
} catch (e) {
  parar(e.message);
}
if (!SUPA_PUBLICA || !SUPA_SECRETA) parar("Preencha as chaves do projeto de testes no .env.teste.local.");

const admin = createClient(SUPA_URL, SUPA_SECRETA, { auth: { persistSession: false } });

// ── Utilidades ──────────────────────────────────────────────────────────────
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const passo = (msg) => console.log(`\n▸ ${msg}`);

function rodarFfmpeg(argumentos, cwd) {
  const r = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...argumentos], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`ffmpeg falhou:\n${r.stderr}`);
}

function duracaoDe(arquivo) {
  const r = spawnSync(ffmpeg, ["-hide_banner", "-i", arquivo], { encoding: "utf8" });
  const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(r.stderr);
  if (!m) throw new Error(`Não consegui ler a duração de ${arquivo}`);
  return (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000;
}

// ── Narração (voz neural pt-BR do Edge, grátis), com cache por frase ───────
async function prepararVozes(textos) {
  mkdirSync(CACHE_VOZ, { recursive: true });
  const vozes = new Map();
  let tts = null;
  for (const texto of textos) {
    const id = createHash("sha1").update(`${VOZ}|${texto}`).digest("hex").slice(0, 16);
    const arquivo = path.join(CACHE_VOZ, `${id}.mp3`);
    if (!existsSync(arquivo)) {
      if (!tts) {
        tts = new MsEdgeTTS();
        await tts.setMetadata(VOZ, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
      }
      const tmp = path.join(CACHE_VOZ, `tmp-${id}`);
      mkdirSync(tmp, { recursive: true });
      for (let tentativa = 1; ; tentativa++) {
        try {
          const { audioFilePath } = await tts.toFile(tmp, texto, { rate: "+5%" });
          renameSync(audioFilePath, arquivo);
          break;
        } catch (e) {
          if (tentativa >= 3) throw new Error(`A voz não respondeu para "${texto}": ${e.message}`);
          await esperar(1500 * tentativa);
          tts = new MsEdgeTTS();
          await tts.setMetadata(VOZ, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
        }
      }
      rmSync(tmp, { recursive: true, force: true });
      process.stdout.write(".");
    }
    vozes.set(texto, { arquivo, duracao: duracaoDe(arquivo) });
  }
  tts?.close?.();
  return vozes;
}

// ── Cursor, círculo do clique (injetados na página) ─────────────────────────
const SCRIPT_CURSOR = (celular) => {
  const montar = () => {
    if (document.getElementById("__estilo-video")) return;
    const estilo = document.createElement("style");
    estilo.id = "__estilo-video";
    estilo.textContent = `
      #__cursor-video { position: fixed; left: 0; top: 0; width: 30px; height: 30px; z-index: 2147483647; pointer-events: none;
        transform: translate(-100px, -100px); filter: drop-shadow(0 2px 3px rgba(0,0,0,.35)); }
      .__toque-video { position: fixed; z-index: 2147483646; pointer-events: none; border-radius: 50%;
        width: 18px; height: 18px; margin: -9px 0 0 -9px; border: 3px solid #cf4a0b; background: rgba(207,74,11,.25);
        animation: __toque-video 650ms ease-out forwards; }
      @keyframes __toque-video { from { transform: scale(1); opacity: 1 } to { transform: scale(4.2); opacity: 0 } }
      .__dedo-video { position: fixed; z-index: 2147483646; pointer-events: none; border-radius: 50%; width: 44px; height: 44px;
        margin: -22px 0 0 -22px; background: rgba(40,40,40,.28); border: 2px solid rgba(255,255,255,.8); animation: __dedo-video 600ms ease-out forwards; }
      @keyframes __dedo-video { from { transform: scale(.7); opacity: 1 } to { transform: scale(1.3); opacity: 0 } }
      html, body, * { cursor: none !important; }
    `;
    document.documentElement.appendChild(estilo);
    if (!celular) {
      const c = document.createElement("div");
      c.id = "__cursor-video";
      c.innerHTML =
        '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2.5 L4 19.5 L8.6 15.3 L11.6 22 L14.6 20.7 L11.7 14.1 L18 14.1 Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
      document.documentElement.appendChild(c);
      const pos = window.__posCursorVideo;
      if (pos) c.style.transform = `translate(${pos[0] - 4}px, ${pos[1] - 2}px)`;
    }
  };
  addEventListener(
    "mousemove",
    (e) => {
      window.__posCursorVideo = [e.clientX, e.clientY];
      try {
        sessionStorage.setItem("__posCursorVideo", JSON.stringify([e.clientX, e.clientY]));
      } catch {}
      const c = document.getElementById("__cursor-video");
      if (c) c.style.transform = `translate(${e.clientX - 4}px, ${e.clientY - 2}px)`;
    },
    true,
  );
  addEventListener(
    "pointerdown",
    (e) => {
      const t = document.createElement("div");
      t.className = celular ? "__dedo-video" : "__toque-video";
      t.style.left = `${e.clientX}px`;
      t.style.top = `${e.clientY}px`;
      document.documentElement.appendChild(t);
      setTimeout(() => t.remove(), 800);
    },
    true,
  );
  try {
    window.__posCursorVideo = JSON.parse(sessionStorage.getItem("__posCursorVideo") ?? "null");
  } catch {}
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar);
  else montar();
  new MutationObserver(montar).observe(document, { childList: true, subtree: true });
};

// ── Gravação de quadros → MP4 (tempo de relógio, 25 quadros por segundo) ────
async function iniciarGravacao(page, arquivo, tamanho) {
  const ff = spawn(
    ffmpeg,
    ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", arquivo],
    { stdio: ["pipe", "ignore", "pipe"] },
  );
  let erroFf = "";
  ff.stderr.on("data", (d) => (erroFf += d));
  const fim = new Promise((r) => ff.on("close", r));

  let ultimo = null;
  let escritos = 0;
  let inicio = 0;
  const escrever = () => {
    if (!ultimo) return;
    const devidos = Math.floor(((performance.now() - inicio) * FPS) / 1000) + 1;
    for (; escritos < devidos; escritos++) ff.stdin.write(ultimo);
  };
  await page.screencast.start({
    size: tamanho,
    quality: 92,
    onFrame: ({ data }) => {
      if (!ultimo) inicio = performance.now();
      ultimo = Buffer.from(data);
      escrever();
    },
  });
  // espera o primeiro quadro
  for (let i = 0; i < 200 && !ultimo; i++) await esperar(25);
  if (!ultimo) throw new Error("O navegador não mandou nenhum quadro da tela.");
  const relogio = setInterval(escrever, 1000 / FPS);
  return {
    agora: () => performance.now() - inicio,
    async parar() {
      escrever();
      clearInterval(relogio);
      await page.screencast.stop().catch(() => {});
      ff.stdin.end();
      const codigo = await fim;
      if (codigo !== 0) throw new Error(`ffmpeg (gravação) falhou: ${erroFf}`);
      return (escritos / FPS) * 1000;
    },
  };
}

// ── O "ator": movimentos devagar, cliques, digitação, legendas e voz ─────────
class Ator {
  constructor(page, gravacao, vozes, contexto) {
    this.page = page;
    this.gravacao = gravacao;
    this.vozes = vozes;
    this.falas = [];
    this.x = LARGURA / 2;
    this.y = ALTURA_APP / 2;
    Object.assign(this, contexto);
  }

  pausa(ms) {
    return esperar(ms);
  }

  /** Narra o texto (legenda + voz) enquanto faz a ação; espera os dois terminarem. */
  async falar(texto, acao) {
    const voz = this.vozes.get(texto);
    const inicio = this.gravacao.agora();
    const duracao = voz?.duracao ?? Math.max(1800, texto.length * 65);
    const fala = { texto, inicio, duracao, fim: inicio + duracao, arquivo: SEM_VOZ ? null : voz?.arquivo };
    this.falas.push(fala);
    const fimDaFala = esperar(duracao + 250);
    if (acao) await acao();
    await fimDaFala;
    fala.fim = Math.max(fala.fim, this.gravacao.agora());
    await esperar(300);
  }

  async mover(x, y, ms) {
    if (this.celular) {
      this.x = x;
      this.y = y;
      return;
    }
    const dx = x - this.x;
    const dy = y - this.y;
    const dist = Math.hypot(dx, dy);
    const dur = ms ?? Math.min(800, 250 + dist * 0.35);
    const x0 = this.x;
    const y0 = this.y;
    // Segue o relógio: termina no tempo certo, mesmo com o navegador ocupado gravando.
    const inicio = performance.now();
    for (;;) {
      const t = Math.min(1, (performance.now() - inicio) / dur);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; // suave no começo e no fim
      await this.page.mouse.move(x0 + dx * e, y0 + dy * e);
      if (t >= 1) break;
      await esperar(12);
    }
    this.x = x;
    this.y = y;
  }

  async centro(alvo) {
    await alvo.waitFor({ state: "visible", timeout: 20_000 });
    await alvo.scrollIntoViewIfNeeded();
    const b = await alvo.boundingBox();
    if (!b) throw new Error("Elemento sem posição na tela.");
    return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
  }

  /** Aponta para um elemento (sem clicar). */
  async apontar(alvo, { ms } = {}) {
    const c = await this.centro(alvo);
    await this.mover(c.x, c.y, ms);
    await esperar(200);
  }

  async clicar(alvo, { antes = 150, depois = 250 } = {}) {
    const c = await this.centro(alvo);
    await this.mover(c.x, c.y);
    await esperar(antes);
    if (this.celular) await alvo.tap();
    else await alvo.click();
    await esperar(depois);
  }

  /** Digita devagar, como uma pessoa. */
  async digitar(alvo, texto, { atraso = 65, limpar = true } = {}) {
    if (alvo) {
      await this.clicar(alvo, { depois: 150 });
      if (limpar) await alvo.fill("");
    }
    await this.page.keyboard.type(texto, { delay: atraso });
    await esperar(250);
  }

  /** Campo de dinheiro (estilo calculadora): limpa e digita os centavos. */
  async valor(alvo, centavos) {
    await this.clicar(alvo, { depois: 120 });
    await this.page.keyboard.press("Delete");
    await this.page.keyboard.type(String(centavos), { delay: 95 });
    await esperar(300);
  }

  /** Rola a página devagar. */
  async rolar(dy, ms = 1200) {
    const inicio = performance.now();
    let feito = 0;
    for (;;) {
      const t = Math.min(1, (performance.now() - inicio) / ms);
      const alvo = dy * (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
      if (Math.abs(alvo - feito) >= 1) {
        await this.page.mouse.wheel(0, alvo - feito);
        feito = alvo;
      }
      if (t >= 1) break;
      await esperar(16);
    }
    await esperar(250);
  }

  async rolarAte(alvo, ms = 1200) {
    await alvo.waitFor({ state: "attached", timeout: 20_000 });
    const b = await alvo.boundingBox();
    if (!b) return;
    const alvoY = ALTURA_APP * 0.28;
    if (this.celular) {
      await alvo.scrollIntoViewIfNeeded();
      return;
    }
    await this.rolar(b.y - alvoY, ms);
  }

  /** Vai para outra tela pelo menu da esquerda, como o dono faria. */
  async menu(nome) {
    const link = this.page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: nome, exact: true });
    const destino = await link.getAttribute("href");
    await this.clicar(link);
    await this.page.waitForURL((u) => u.pathname.startsWith(destino));
  }

  /** Quanto dinheiro o sistema espera na gaveta do caixa aberto do dono (centavos). */
  async esperadoNaGaveta() {
    const { dono, donoId, lojaId } = this.dados;
    const { data: caixa, error } = await admin.from("caixas").select("id").eq("loja_id", lojaId).eq("operador_id", donoId).eq("status", "aberto").single();
    if (error) throw error;
    const { data: resumo, error: e2 } = await dono.rpc("resumo_caixa", { p_caixa: caixa.id });
    if (e2) throw e2;
    return Number(resumo.dinheiro_esperado);
  }
}

// ── Servidor do sistema (projeto de testes) ─────────────────────────────────
async function subirSistema() {
  if (URL_PRONTA) return { url: URL_PRONTA.replace(/\/$/, ""), parar: () => {} };
  const next = path.join(RAIZ, "node_modules/next/dist/bin/next");
  passo("Compilando o sistema com o projeto de testes (2 a 4 minutos)…");
  const b = spawnSync(process.execPath, [next, "build"], { stdio: "inherit", env: process.env });
  if (b.status !== 0) throw new Error("A compilação falhou.");
  passo(`Subindo o sistema na porta ${PORTA}…`);
  const filho = spawn(process.execPath, [next, "start", "-p", String(PORTA)], { stdio: ["ignore", "ignore", "inherit"], env: process.env });
  const url = `http://localhost:${PORTA}`;
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${url}/entrar`);
      if (r.ok) return { url, parar: () => filho.kill() };
    } catch {}
    await esperar(1000);
  }
  filho.kill();
  throw new Error("O sistema não respondeu na porta 3300.");
}

// ── Dados da gravação (só no projeto de testes) ─────────────────────────────
function iso(ms) {
  return new Date(ms).toISOString();
}

async function prepararDados(ids) {
  const { data: lojas, error } = await admin.from("lojas").select("id, nome, demo").eq("nome", DEMO.loja);
  if (error) throw error;
  const dono = createClient(SUPA_URL, SUPA_PUBLICA, { auth: { persistSession: false } });
  const { data: sessao, error: e1 } = await dono.auth.signInWithPassword({ email: DEMO.email, password: DEMO.senha });
  if (e1) throw new Error(`Não consegui entrar como ${DEMO.email} no projeto de testes: ${e1.message}. Rode "npm run db:demo".`);
  const donoId = sessao.user.id;
  const { data: membros } = await admin.from("membros").select("loja_id").eq("user_id", donoId);
  const loja = (lojas ?? []).find((l) => membros?.some((m) => m.loja_id === l.id));
  if (!loja) throw new Error(`A loja "${DEMO.loja}" não existe no projeto de testes. Rode "npm run db:demo".`);

  // Se uma gravação anterior parou no meio, desfaz a assinatura de mostra.
  await desligarAssinaturaDeMostra(loja.id);

  // Fecha caixas abertos de dias anteriores e o do dono hoje, para o vídeo abrir um caixa novo.
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const { data: abertos } = await admin.from("caixas").select("id, numero, aberto_em, operador_id").eq("loja_id", loja.id).eq("status", "aberto");
  for (const c of abertos ?? []) {
    const diaCaixa = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(c.aberto_em));
    if (diaCaixa >= hoje && (c.operador_id !== donoId || !ids.includes("abrir-caixa"))) continue;
    const { data: resumo, error: e2 } = await dono.rpc("resumo_caixa", { p_caixa: c.id });
    if (e2) throw e2;
    const esperado = Number(resumo.dinheiro_esperado);
    const fechadoEm = Math.min(Date.parse(c.aberto_em) + 8 * 36e5, Date.now() - 6e4);
    const { error: e3 } = await admin
      .from("caixas")
      .update({
        status: "fechado",
        fechado_em: iso(fechadoEm),
        fechado_por: donoId,
        contado_centavos: esperado,
        esperado_centavos: esperado,
        diferenca_centavos: 0,
        deixado_centavos: Math.min(10000, esperado),
        resumo: { ...resumo, contado: esperado, diferenca: 0, deixado: Math.min(10000, esperado) },
      })
      .eq("id", c.id);
    if (e3) throw e3;
    console.log(`  caixa nº ${c.numero} fechado para a gravação`);
  }

  // Gravando só a venda (sem "Abrir o caixa"): precisa de um caixa aberto do dono.
  if (!ids.includes("abrir-caixa") && ids.some((i) => ["venda", "fiado", "fechar-caixa"].includes(i))) {
    const { count } = await admin.from("caixas").select("id", { count: "exact", head: true }).eq("loja_id", loja.id).eq("operador_id", donoId).eq("status", "aberto");
    if (!count) {
      const { error: e4 } = await dono.rpc("abrir_caixa", { p_loja: loja.id, p_fundo_centavos: 10000 });
      if (e4) throw e4;
      console.log("  caixa do dono aberto para a gravação");
    }
  }

  // O produto cadastrado no vídeo não pode existir antes (sobra de uma gravação anterior).
  if (ids.includes("produtos")) {
    const { data: velhos } = await admin.from("produtos").select("id").eq("loja_id", loja.id).eq("nome", DEMO.produtoNovo);
    for (const v of velhos ?? []) {
      const { error: e5 } = await admin.from("produtos").delete().eq("id", v.id);
      if (e5) throw new Error(`Não consegui apagar o "${DEMO.produtoNovo}" da gravação anterior: ${e5.message}`);
    }
  }

  // Um código de barras de verdade da loja, para o leitor.
  const { data: produtos } = await admin.from("produtos").select("id, nome").eq("loja_id", loja.id).in("nome", DEMO.produtosComCodigo);
  const { data: codigos } = await admin
    .from("produto_codigos")
    .select("produto_id, codigo")
    .eq("loja_id", loja.id)
    .in("produto_id", (produtos ?? []).map((p) => p.id));
  const comCodigo = DEMO.produtosComCodigo
    .map((nome) => {
      const p = produtos?.find((x) => x.nome === nome);
      const c = p && codigos?.find((x) => x.produto_id === p.id && /^\d{13}$/.test(x.codigo));
      return c ? { nome, codigo: c.codigo } : null;
    })
    .find(Boolean);
  if (!comCodigo) throw new Error("Nenhum produto da loja de demonstração tem código de barras.");

  // WhatsApp comercial para o encerramento: VIDEO_WHATSAPP no .env.teste.local, ou o do painel de testes.
  const { data: cfg } = await admin.from("saas_config").select("whatsapp_comercial").maybeSingle();
  const whatsapp = (process.env.VIDEO_WHATSAPP ?? cfg?.whatsapp_comercial ?? "").replace(/\D/g, "") || null;

  return { lojaId: loja.id, donoId, dono, produtoCodigo: comCodigo, whatsapp };
}

/** Assinatura de exemplo, SÓ no projeto de testes e só durante o capítulo "Minha assinatura". */
async function ligarAssinaturaDeMostra(lojaId) {
  const { data: plano, error } = await admin.from("planos").select("id, nome, valor_mensal_centavos").eq("nome", "Completo").single();
  if (error) throw error;
  const hoje = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()) + "T12:00:00Z");
  const proxima = new Date(hoje.getTime() + 15 * 864e5);
  const dia = Math.min(proxima.getUTCDate(), 28);
  const mes = (deslocamento) => {
    const d = new Date(Date.UTC(proxima.getUTCFullYear(), proxima.getUTCMonth() + deslocamento, dia, 12));
    return d.toISOString().slice(0, 10);
  };
  const valor = plano.valor_mensal_centavos;
  let e = (await admin.from("lojas").update({ demo: false }).eq("id", lojaId)).error;
  if (e) throw e;
  e = (
    await admin.from("assinaturas").insert({
      loja_id: lojaId,
      plano_id: plano.id,
      ciclo: "mensal",
      valor_centavos: valor,
      dia_vencimento: dia,
      dono_nome: "Ana Ribeiro",
      dono_email: DEMO.email,
      dono_whatsapp: "11987650000",
      dono_documento: "52998224725",
    })
  ).error;
  if (e) throw e;
  const mensalidades = [-3, -2, -1].map((d) => {
    const venc = mes(d);
    return {
      loja_id: lojaId,
      vencimento: venc,
      ciclo: "mensal",
      plano_nome: plano.nome,
      valor_bruto_centavos: valor,
      valor_centavos: valor,
      status: "paga",
      paga_em: `${venc}T14:${10 + (d + 3) * 7}:00-03:00`,
      forma_pagamento: "pix",
    };
  });
  mensalidades.push({ loja_id: lojaId, vencimento: mes(0), ciclo: "mensal", plano_nome: plano.nome, valor_bruto_centavos: valor, valor_centavos: valor, status: "aberta", paga_em: null, forma_pagamento: null });
  e = (await admin.from("mensalidades").insert(mensalidades)).error;
  if (e) throw e;
}

async function desligarAssinaturaDeMostra(lojaId) {
  await admin.from("mensalidades").delete().eq("loja_id", lojaId);
  await admin.from("assinatura_historico").delete().eq("loja_id", lojaId);
  await admin.from("assinaturas").delete().eq("loja_id", lojaId);
  const { error } = await admin.from("lojas").update({ demo: true }).eq("id", lojaId);
  if (error) throw error;
}

// ── Montagem: legenda na faixa de baixo + narração → MP4 do capítulo ─────────
function quebrarLinhas(texto, max = 64) {
  const palavras = texto.split(/\s+/);
  const linhas = [""];
  for (const p of palavras) {
    const atual = linhas[linhas.length - 1];
    if (atual && (atual + " " + p).length > max) linhas.push(p);
    else linhas[linhas.length - 1] = atual ? `${atual} ${p}` : p;
  }
  if (linhas.length > 2) {
    // equilibra em duas linhas
    const meio = Math.ceil(palavras.length / 2);
    return [palavras.slice(0, meio).join(" "), palavras.slice(meio).join(" ")];
  }
  return linhas;
}

function montarCapitulo({ id, video, duracao, falas, celular }, destino, trabalho) {
  const seg = (ms) => (ms / 1000).toFixed(3);
  const filtros = [];
  const fonte = FONTE.replace(":", "\\:");
  // 1) o vídeo do app ocupa a parte de cima; no celular, o aparelho fica no meio de um fundo.
  if (celular) {
    filtros.push(
      `[0:v]scale=-2:${ALTURA_APP - 60},pad=${LARGURA}:${ALTURA}:(ow-iw)/2:30:color=0x26201c,setsar=1[base]`,
    );
  } else {
    filtros.push(`[0:v]pad=${LARGURA}:${ALTURA}:0:0:color=0x1c1917,setsar=1[base]`);
  }
  // 2) legendas (uma drawtext por linha, só no tempo da fala)
  let rotulo = "base";
  falas.forEach((f, i) => {
    const linhas = quebrarLinhas(f.texto);
    const ate = Math.min(Math.max(f.inicio + f.duracao + 250, f.fim ?? 0), duracao);
    linhas.forEach((linha, j) => {
      const arq = `leg-${i}-${j}.txt`;
      writeFileSync(path.join(trabalho, arq), linha, "utf8");
      const y = linhas.length === 1 ? ALTURA - FAIXA / 2 - 21 : ALTURA - FAIXA / 2 - 46 + j * 50;
      const novo = `l${i}_${j}`;
      filtros.push(
        `[${rotulo}]drawtext=fontfile='${fonte}':textfile=${arq}:expansion=none:fontsize=38:fontcolor=white:x=(w-text_w)/2:y=${y}:enable='between(t,${seg(f.inicio)},${seg(ate)})'[${novo}]`,
      );
      rotulo = novo;
    });
  });
  filtros.push(`[${rotulo}]format=yuv420p[v]`);

  // 3) narração: cada fala no seu tempo
  const entradas = ["-i", video];
  const comVoz = falas.filter((f) => f.arquivo);
  comVoz.forEach((f, i) => {
    entradas.push("-i", f.arquivo);
    const atraso = Math.round(f.inicio);
    filtros.push(`[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${atraso}|${atraso}[a${i}]`);
  });
  if (comVoz.length) {
    filtros.push(`${comVoz.map((_, i) => `[a${i}]`).join("")}amix=inputs=${comVoz.length}:normalize=0:dropout_transition=0,apad[a]`);
  } else {
    entradas.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");
    filtros.push(`[1:a]anull[a]`);
  }
  writeFileSync(path.join(trabalho, `filtros-${id}.txt`), filtros.join(";\n"), "utf8");
  rodarFfmpeg(
    [...entradas, "-filter_complex_script", `filtros-${id}.txt`, "-map", "[v]", "-map", "[a]", "-t", seg(duracao),
      "-r", String(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
      "-movflags", "+faststart", destino],
    trabalho,
  );
}

function juntarCapitulos(arquivos, destino) {
  const lista = path.join(TRABALHO, "lista.txt");
  writeFileSync(lista, arquivos.map((a) => `file '${a.replace(/\\/g, "/")}'`).join("\n"), "utf8");
  rodarFfmpeg(["-f", "concat", "-safe", "0", "-i", lista, "-c", "copy", "-movflags", "+faststart", destino]);
}

const formatarTempo = (ms) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// ── Principal ───────────────────────────────────────────────────────────────
async function main() {
  const capitulos = CAPITULOS.map((c, i) => ({ ...c, numero: i + 1, arquivo: path.join(PASTA_CAPS, `${String(i + 1).padStart(2, "0")}-${c.id}.mp4`) }));
  if (SO) {
    const desconhecidos = SO.filter((s) => !capitulos.some((c) => c.id === s));
    if (desconhecidos.length) parar(`Capítulo desconhecido: ${desconhecidos.join(", ")}. Use: ${capitulos.map((c) => c.id).join(", ")}`);
  }
  const gravar = capitulos.filter((c) => !SO || SO.includes(c.id));

  mkdirSync(PASTA_CAPS, { recursive: true });
  rmSync(TRABALHO, { recursive: true, force: true });
  mkdirSync(TRABALHO, { recursive: true });

  if (!SEM_DEMO && !SO) {
    passo("Recriando as lojas de demonstração no projeto de TESTES…");
    // O banco grátis às vezes estoura o tempo numa gravação grande: tenta de novo.
    for (let tentativa = 1; ; tentativa++) {
      const r = spawnSync(process.execPath, ["scripts/demo.mjs"], { stdio: "inherit", env: process.env });
      if (r.status === 0) break;
      if (tentativa >= 3) throw new Error("Não consegui recriar as lojas de demonstração (3 tentativas).");
      console.log(`  tentando de novo (${tentativa + 1}/3)…`);
      await esperar(10_000);
    }
  }

  passo("Preparando os dados da gravação…");
  const dados = await prepararDados(gravar.map((c) => c.id));

  passo("Gerando a narração (voz pt-BR)…");
  const textos = [...new Set(gravar.flatMap((c) => Object.values(c.falas ?? {})))];
  const vozes = SEM_VOZ ? new Map() : await prepararVozes(textos);
  console.log(`  ${vozes.size} falas prontas`);

  const sistema = await subirSistema();
  const browser = await chromium.launch();
  let assinaturaLigada = false;
  try {
    // Sessão do dono (para os capítulos que já começam logados).
    const ctxLogin = await browser.newContext({ baseURL: sistema.url });
    const cookieLoja = [{ name: "balcao_loja", value: dados.lojaId, url: sistema.url }];
    await ctxLogin.addCookies(cookieLoja);
    const pg = await ctxLogin.newPage();
    await pg.goto("/entrar");
    await pg.getByLabel("E-mail").fill(DEMO.email);
    await pg.getByLabel("Senha", { exact: true }).fill(DEMO.senha);
    await pg.getByRole("button", { name: "Entrar" }).click();
    await pg.waitForURL(/\/painel/, { timeout: 60_000 });
    // aquece as telas (a primeira visita é mais lenta)
    for (const rota of ["/painel", "/vender", "/caixa", "/produtos", "/clientes", "/relatorios", "/configuracoes", "/vendas", "/assinatura"]) {
      await pg.goto(rota);
      await pg.waitForLoadState("networkidle").catch(() => {});
    }
    const sessao = await ctxLogin.storageState();
    await ctxLogin.close();

    for (const cap of gravar) {
      passo(`Gravando ${cap.numero}. ${cap.titulo}`);
      if (cap.id === "assinatura") {
        await ligarAssinaturaDeMostra(dados.lojaId);
        assinaturaLigada = true;
      }
      const celular = !!cap.celular;
      const viewport = celular ? { width: 390, height: 844 } : { width: LARGURA, height: ALTURA_APP };
      const ctx = await browser.newContext({
        baseURL: sistema.url,
        viewport,
        deviceScaleFactor: celular ? 2 : 1,
        isMobile: celular,
        hasTouch: celular,
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
        storageState: cap.semLogin ? undefined : sessao,
        colorScheme: "light",
      });
      await ctx.addCookies(cookieLoja);
      await ctx.addInitScript(SCRIPT_CURSOR, celular);
      const page = await ctx.newPage();
      page.setDefaultTimeout(30_000);
      if (cap.preparar) await cap.preparar({ page, dados });
      await page.waitForLoadState("networkidle").catch(() => {});
      await esperar(400);

      const videoBruto = path.join(TRABALHO, `${cap.id}-bruto.mp4`);
      const tamanho = celular ? { width: 780, height: 1688 } : { width: LARGURA, height: ALTURA_APP };
      const gravacao = await iniciarGravacao(page, videoBruto, tamanho);
      const ator = new Ator(page, gravacao, vozes, { celular, dados, url: sistema.url });
      await page.mouse.move(ator.x, ator.y).catch(() => {});
      await esperar(500);
      let duracao = 0;
      try {
        await cap.rodar(ator);
        await esperar(700);
      } catch (e) {
        await page.screenshot({ path: path.join(PASTA, `erro-${cap.id}.png`) }).catch(() => {});
        throw new Error(`Capítulo "${cap.titulo}": ${e.message}\n  (foto da tela em videos/erro-${cap.id}.png)`);
      } finally {
        duracao = await gravacao.parar();
        await ctx.close();
      }
      if (cap.id === "assinatura") {
        await desligarAssinaturaDeMostra(dados.lojaId);
        assinaturaLigada = false;
      }
      const trabalho = path.join(TRABALHO, cap.id);
      mkdirSync(trabalho, { recursive: true });
      montarCapitulo({ id: cap.id, video: videoBruto, duracao, falas: ator.falas, celular }, cap.arquivo, trabalho);
      console.log(`  ✓ ${path.relative(RAIZ, cap.arquivo)} (${formatarTempo(duracao)})`);
    }
  } finally {
    if (assinaturaLigada) await desligarAssinaturaDeMostra(dados.lojaId).catch((e) => console.error("  ✖ Não desfiz a assinatura de mostra:", e.message));
    await browser.close();
    sistema.parar();
  }

  passo("Montando o vídeo completo…");
  const faltando = capitulos.filter((c) => !existsSync(c.arquivo));
  if (faltando.length) {
    console.log(`  Faltam capítulos (${faltando.map((c) => c.id).join(", ")}); o vídeo completo não foi montado.`);
  } else {
    juntarCapitulos(capitulos.map((c) => c.arquivo), VIDEO_COMPLETO);
    // índice com o começo de cada capítulo (serve para o YouTube e para a página de Ajuda)
    let t = 0;
    const indice = capitulos.map((c) => {
      const linha = `${formatarTempo(t)} ${c.titulo}`;
      t += duracaoDe(c.arquivo);
      return linha;
    });
    writeFileSync(path.join(PASTA, "capitulos.txt"), indice.join("\n") + "\n", "utf8");
    console.log(`  ✓ ${path.relative(RAIZ, VIDEO_COMPLETO)} (${formatarTempo(t)}, ${(statSync(VIDEO_COMPLETO).size / 1e6).toFixed(1)} MB)`);
  }
  rmSync(TRABALHO, { recursive: true, force: true });
  for (const f of readdirSync(PASTA)) if (f.startsWith("erro-")) rmSync(path.join(PASTA, f), { force: true });
  console.log(`\nPronto. Arquivos em ${PASTA}\n`);
}

main().catch((e) => {
  console.error(`\n✖ ${e.message}\n`);
  process.exitCode = 1;
});

