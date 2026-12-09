// Atalhos da CLI do Supabase.
//
//   npm run db:push            migrações no projeto de TESTES (.env.teste.local)
//   npm run db:types           tipos gerados a partir do projeto de TESTES
//   npm run db:push:producao   migrações no banco de PRODUÇÃO (.env.local) — só quando pedido
//   npm run db:link            liga a CLI ao projeto de produção (uma vez por computador)
//
// Opções extras vão para a CLI, ex.: npm run db:push -- --dry-run
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ehBancoDeTestes, ehBancoProtegido, refDoProjeto } from "../src/lib/banco-protegido.mjs";

const [comando, alvo, ...extras] = process.argv.slice(2);
if (!["testes", "producao"].includes(alvo)) parar("Uso: node scripts/supabase.mjs <link|push|types> <testes|producao> [opções]");

// Testes: primeiro o .env.teste.local (vale mais); o que faltar (ex.: o token
// da conta do Supabase) vem do .env.local. Produção: só o .env.local.
if (alvo === "testes") {
  if (!existsSync(".env.teste.local")) parar("Falta o arquivo .env.teste.local (chaves do projeto de TESTES).");
  process.loadEnvFile(".env.teste.local");
}
process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ref = refDoProjeto(url);
if (alvo === "testes" && !ehBancoDeTestes(url)) parar(`O .env.teste.local não aponta para o projeto de testes (SUPABASE_PROJETO_TESTES).`);
if (alvo === "producao" && !ehBancoProtegido(url)) parar("O .env.local não aponta para o banco de produção.");
if (extras.some((e) => e.startsWith("--include-seed"))) parar("Seed não roda por aqui (e nunca na produção).");

function parar(msg) {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
}

function exigir(...nomes) {
  const faltando = nomes.filter((n) => !process.env[n]);
  if (faltando.length) parar(`Preencha no ${alvo === "testes" ? ".env.teste.local" : ".env.local"}: ${faltando.join(", ")}`);
}

// A CLI lê SUPABASE_DB_PASSWORD e SUPABASE_ACCESS_TOKEN direto do ambiente.
// Chama a CLI instalada no projeto com o próprio Node (sem shell).
const CLI = fileURLToPath(new URL("../node_modules/supabase/dist/supabase.js", import.meta.url));

function supabase(args, { capturar = false } = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    stdio: capturar ? ["inherit", "pipe", "inherit"] : "inherit",
    env: process.env,
    encoding: "utf8",
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
  return r.stdout;
}

/** Endereço de conexão do projeto de testes (pooler, modo sessão), sem trocar o "link" da produção. */
async function enderecoDoBancoDeTestes() {
  exigir("SUPABASE_ACCESS_TOKEN", "SUPABASE_DB_PASSWORD");
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/database/pooler`, {
    headers: { Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}` },
  });
  if (!r.ok) parar(`Não consegui ler a conexão do projeto de testes (HTTP ${r.status}). O token do .env.local é da mesma conta do Supabase?`);
  const [p] = (await r.json()).filter((c) => c.database_type === "PRIMARY");
  if (!p) parar("O projeto de testes não informou a conexão.");
  const senha = encodeURIComponent(process.env.SUPABASE_DB_PASSWORD);
  return `postgresql://${p.db_user}:${senha}@${p.db_host}:5432/${p.db_name}`;
}

switch (comando) {
  case "link":
    if (alvo !== "producao") parar("O link é só da produção; o projeto de testes não precisa.");
    exigir("SUPABASE_PROJECT_REF", "SUPABASE_DB_PASSWORD");
    supabase(["link", "--project-ref", process.env.SUPABASE_PROJECT_REF, ...extras]);
    break;
  case "push":
    if (alvo === "producao") {
      exigir("SUPABASE_DB_PASSWORD");
      console.log("\n  ⚠  Migrações no banco de PRODUÇÃO.\n");
      // CLI v3: sem --remote o push mira um banco local (Docker). Aqui é o projeto linkado.
      supabase(["db", "push", "--remote", ...extras]);
    } else {
      console.log(`\n  Migrações no projeto de TESTES (${ref}).\n`);
      supabase(["db", "push", `--remote=${await enderecoDoBancoDeTestes()}`, ...extras]);
    }
    break;
  case "types": {
    const tipos = supabase(["gen", "types", "typescript", `--remote=${ref}`, "--schema", "public"], { capturar: true });
    writeFileSync("src/types/database.ts", `// Gerado por \`npm run db:types\`. Não edite à mão.\n${tipos}`);
    console.log(`✓ src/types/database.ts atualizado (projeto de ${alvo === "testes" ? "testes" : "produção"})`);
    break;
  }
  default:
    parar("Uso: node scripts/supabase.mjs <link|push|types> <testes|producao> [opções]");
}
