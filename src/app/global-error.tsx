"use client";

import { useEffect } from "react";

/**
 * Último recurso: erro no próprio layout raiz. Aqui não há o CSS do sistema,
 * por isso os estilos ficam escritos direto no HTML.
 */
export default function ErroGeral({ error, retry }: { error: unknown; retry: () => void }) {
  const codigo = error && typeof error === "object" && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#fbfaf9", color: "#1c1917" }}>
        <main style={{ maxWidth: 420, margin: "0 auto", padding: "15vh 24px", textAlign: "center" }}>
          <h1 style={{ fontSize: 22, marginBottom: 8 }}>Não conseguimos abrir o Balcão PDV</h1>
          <p style={{ color: "#57534e", lineHeight: 1.5 }}>
            Pode ser uma falha rápida na internet ou no servidor. Nenhuma venda foi perdida.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ marginTop: 16, padding: "12px 24px", fontSize: 16, fontWeight: 600, border: 0, borderRadius: 10, background: "#cf4a0b", color: "#fff", cursor: "pointer" }}
          >
            Tentar de novo
          </button>
          {codigo && (
            <p style={{ marginTop: 24, fontSize: 12, color: "#78716c" }}>
              Se continuar acontecendo, mande este código para o suporte: <code>{codigo}</code>
            </p>
          )}
        </main>
      </body>
    </html>
  );
}
