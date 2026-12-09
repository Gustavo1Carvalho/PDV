import { defineConfig, devices } from "@playwright/test";
import { exigirBancoDeTeste } from "./src/lib/banco-protegido.mjs";

// Carrega o .env.local (Node 20.12+). Um arquivo .env.teste.local, se existir,
// tem prioridade: é onde fica o endereço do banco LOCAL dos testes.
for (const arquivo of [".env.teste.local", ".env.local"]) {
  try {
    process.loadEnvFile(arquivo);
  } catch {}
}

// Trava: os testes criam e apagam lojas e contas. Nunca no banco de produção.
exigirBancoDeTeste(process.env.NEXT_PUBLIC_SUPABASE_URL, "Os testes de navegador (Playwright)");

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  // Um navegador por vez: dois ao mesmo tempo num servidor recém-ligado
  // deixavam tudo lento (login de 10–15 s) e o teste deixava de ser fiel.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3200",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "tablet", use: { ...devices["iPad (gen 7) landscape"], browserName: "chromium" } },
  ],
  // Testa a versão de PRODUÇÃO (já compilada): sem a compilação sob demanda do
  // modo dev, que deixava a primeira ação lenta. Porta própria para não
  // conflitar com o `npm run dev` de quem está programando.
  webServer: {
    command: "npm run build && npm run start -- -p 3200",
    url: "http://localhost:3200",
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
