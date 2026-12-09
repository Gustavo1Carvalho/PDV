import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "supabase/tests/**/*.test.ts"],
    testTimeout: 15_000,
    // Trava: nada de Supabase ou Asaas pela internet nos testes (ver o arquivo).
    setupFiles: ["./vitest.setup.ts"],
  },
});
