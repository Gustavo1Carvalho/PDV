/**
 * npm run dev           → sistema no computador usando o projeto de TESTES
 *                         (variáveis do .env.teste.local; o que faltar vem do .env.local)
 * npm run dev:producao  → usando o banco de PRODUÇÃO (.env.local). Só quando pedido.
 *
 * O Next.js não troca uma variável que já veio do ambiente, então as do
 * .env.teste.local, carregadas aqui primeiro, valem mais que as do .env.local.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ehBancoDeTestes, ehBancoProtegido, refDoProjeto } from "../src/lib/banco-protegido.mjs";

const producao = process.argv.includes("--producao");
const extras = process.argv.slice(2).filter((a) => a !== "--producao");

function parar(msg) {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
}

if (producao) {
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!ehBancoProtegido(url)) parar("O .env.local não aponta para o banco de produção.");
  console.log("\n  ⚠  BANCO DE PRODUÇÃO: tudo o que for feito aqui mexe nas lojas reais.\n");
} else {
  if (!existsSync(".env.teste.local")) {
    parar("Falta o arquivo .env.teste.local (chaves do projeto de TESTES).\n  Para usar a produção de propósito: npm run dev:producao");
  }
  process.loadEnvFile(".env.teste.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const faltando = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "SUPABASE_PROJETO_TESTES"].filter(
    (n) => !process.env[n],
  );
  if (faltando.length) parar(`Preencha no .env.teste.local: ${faltando.join(", ")}`);
  if (!ehBancoDeTestes(url)) {
    parar(`O endereço do .env.teste.local (${refDoProjeto(url) ?? url}) não é o projeto de testes (SUPABASE_PROJETO_TESTES).`);
  }
  console.log(`\n  Projeto de TESTES (${refDoProjeto(url)}). Para a produção: npm run dev:producao\n`);
}

const next = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const filho = spawn(process.execPath, [next, "dev", ...extras], { stdio: "inherit", env: process.env });
filho.on("exit", (codigo) => process.exit(codigo ?? 0));
for (const sinal of ["SIGINT", "SIGTERM"]) process.on(sinal, () => filho.kill(sinal));
