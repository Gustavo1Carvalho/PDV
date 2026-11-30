import type { Metadata } from "next";
import { RedefinirForm } from "@/features/auth/components/senha-forms";
import { TituloAuth } from "../_titulo";

export const metadata: Metadata = { title: "Nova senha" };

// Acesso protegido pelo proxy: só chega aqui quem abriu o link de recuperação (já com sessão).
export default function RedefinirSenhaPage() {
  return (
    <>
      <TituloAuth titulo="Crie uma nova senha" subtitulo="Depois de salvar, você entra direto no sistema." />
      <RedefinirForm />
    </>
  );
}
