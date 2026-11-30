// Atalhos da CLI do Supabase usando as variáveis do .env.local.
// Uso: npm run db:link | db:push | db:types
// (o package.json chama este script com `node --env-file=.env.local`)
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const comando = process.argv[2];
// Opções extras repassadas à CLI, ex.: npm run db:push -- --yes
const extras = process.argv.slice(3);
const ref = process.env.SUPABASE_PROJECT_REF;

function exigir(...nomes) {
  const faltando = nomes.filter((n) => !process.env[n]);
  if (faltando.length) {
    console.error(`\n✖ Preencha no .env.local: ${faltando.join(", ")}\n`);
    process.exit(1);
  }
}

// A CLI lê SUPABASE_DB_PASSWORD (e SUPABASE_ACCESS_TOKEN, se existir) direto do
// ambiente, então a senha nunca aparece na linha de comando. Sem token no
// .env.local, ela usa o login feito com `npx supabase login`.
// Chama a CLI instalada no projeto com o próprio Node (sem shell: nada de
// concatenação de argumentos).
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

switch (comando) {
  case "link":
    exigir("SUPABASE_PROJECT_REF", "SUPABASE_DB_PASSWORD");
    supabase(["link", "--project-ref", ref, ...extras]);
    break;
  case "push":
    exigir("SUPABASE_DB_PASSWORD");
    // CLI v3: sem --remote o push mira um banco local (Docker). Aqui é sempre o projeto linkado.
    supabase(["db", "push", "--remote", ...extras]);
    break;
  case "types": {
    exigir("SUPABASE_PROJECT_REF");
    const tipos = supabase(["gen", "types", "typescript", `--remote=${ref}`, "--schema", "public"], { capturar: true });
    writeFileSync("src/types/database.ts", `// Gerado por \`npm run db:types\`. Não edite à mão.\n${tipos}`);
    console.log("✓ src/types/database.ts atualizado");
    break;
  }
  default:
    console.error("Uso: node scripts/supabase.mjs <link|push|types>");
    process.exit(1);
}
