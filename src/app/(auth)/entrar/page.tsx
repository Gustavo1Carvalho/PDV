import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EntrarForm } from "@/features/auth/components/entrar-form";
import { TituloAuth } from "../_titulo";

export const metadata: Metadata = { title: "Entrar" };

export default function EntrarPage() {
  return (
    <>
      <TituloAuth
        titulo="Entrar no Balcão"
        subtitulo={
          <>
            Ainda não tem conta?{" "}
            <Link href="/cadastrar" className="font-medium text-foreground underline underline-offset-4">
              Teste grátis por 14 dias
            </Link>
          </>
        }
      />
      {/* useSearchParams (next, erro) é lido no cliente: precisa de Suspense. */}
      <Suspense>
        <EntrarForm />
      </Suspense>
    </>
  );
}
