import type { Metadata } from "next";
import Link from "next/link";
import { RecuperarForm } from "@/features/auth/components/senha-forms";
import { TituloAuth } from "../_titulo";

export const metadata: Metadata = { title: "Recuperar senha" };

export default function RecuperarSenhaPage() {
  return (
    <>
      <TituloAuth
        titulo="Recuperar senha"
        subtitulo="Informe o e-mail da sua conta e enviaremos um link para criar uma nova senha."
      />
      <RecuperarForm />
      <p className="mt-6 text-center text-sm">
        <Link href="/entrar" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Voltar para o login
        </Link>
      </p>
    </>
  );
}
