import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Só no `npm run dev`: deixa celular e tablet da mesma rede Wi-Fi abrirem pelo
  // endereço deste computador (teste em aparelhos reais). Se o IP mudar, troque aqui.
  allowedDevOrigins: ["192.168.1.45"],
  turbopack: {
    // Raiz explícita: há um package-lock.json solto na pasta do usuário que confundiria a detecção.
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
