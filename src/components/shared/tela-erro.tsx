"use client";

import Link from "next/link";
import { useEffect } from "react";
import { MessageCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWhatsappSuporte } from "@/components/shared/suporte";
import { linkWhatsapp } from "@/features/assinatura/situacao";

/** Código curto que o Next coloca nos erros do servidor, para achar no log. */
function codigoDoErro(error: unknown): string | null {
  if (error && typeof error === "object" && "digest" in error && typeof error.digest === "string") {
    return error.digest;
  }
  return null;
}

/**
 * Tela de erro em português, usada pelos arquivos error.tsx.
 * "Tentar de novo" busca a página outra vez no servidor (retry), o que resolve
 * as falhas passageiras de conexão com o banco.
 */
export function TelaErro({
  error,
  retry,
  saida = { href: "/vender", texto: "Ir para Vender" },
}: {
  error: unknown;
  retry: () => void;
  saida?: { href: string; texto: string };
}) {
  const codigo = codigoDoErro(error);
  const whatsapp = useWhatsappSuporte();
  const zap = linkWhatsapp(
    whatsapp,
    `Olá! Apareceu um erro no Balcão PDV.${codigo ? ` Código: ${codigo}.` : ""}`,
  );

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 px-2 py-12 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-warning-soft text-2xl font-bold" aria-hidden>
        !
      </div>
      <h1 className="text-xl font-semibold">Não conseguimos abrir esta tela</h1>
      <p className="text-muted-foreground">
        Pode ser uma falha rápida na internet ou no servidor. Nenhuma venda foi perdida. Clique em “Tentar de novo”.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="lg" onClick={() => retry()}>
          Tentar de novo
        </Button>
        <Button size="lg" variant="outline" asChild>
          <Link href={saida.href}>{saida.texto}</Link>
        </Button>
      </div>
      {zap && (
        <Button variant="link" asChild>
          <a href={zap} target="_blank" rel="noopener noreferrer">
            <MessageCircleIcon /> Avisar o suporte
          </a>
        </Button>
      )}
      {codigo && (
        <p className="text-xs text-muted-foreground">
          Código do erro: <span className="font-mono">{codigo}</span>
        </p>
      )}
    </div>
  );
}
