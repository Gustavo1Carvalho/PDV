import type { Metadata } from "next";
import Link from "next/link";
import { CadastrarForm } from "@/features/auth/components/cadastrar-form";
import { TituloAuth } from "../_titulo";

export const metadata: Metadata = { title: "Criar conta" };

export default function CadastrarPage() {
  return (
    <>
      <TituloAuth
        titulo="Crie sua conta"
        subtitulo={
          <>
            Já tem conta?{" "}
            <Link href="/entrar" className="font-medium text-foreground underline underline-offset-4">
              Entrar
            </Link>
          </>
        }
      />
      <CadastrarForm />
    </>
  );
}
