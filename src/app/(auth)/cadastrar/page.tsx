import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FalarConosco } from "@/features/assinatura/components/falar-conosco";
import { TituloAuth } from "../_titulo";

export const metadata: Metadata = { title: "Quero usar o Balcão PDV" };

/**
 * Não há cadastro livre: o Balcão PDV cadastra a loja e manda ao dono um link
 * de acesso pelo WhatsApp. Aqui a pessoa fala com a gente.
 */
export default function CadastrarPage() {
  return (
    <>
      <TituloAuth
        titulo="Quero usar o Balcão PDV"
        subtitulo={
          <>
            Já tem conta?{" "}
            <Link href="/entrar" className="font-medium text-foreground underline underline-offset-4">
              Entrar
            </Link>
          </>
        }
      />
      <div className="flex flex-col gap-4 text-sm text-pretty text-muted-foreground">
        <p>
          A gente cadastra a sua loja com o plano certo para o seu negócio e manda o link de acesso pelo WhatsApp. Com o link, você cria a sua senha e já
          entra como dono.
        </p>
        <p>Recebeu o link de uma loja? Abra o link: ele leva direto para a criação da sua conta.</p>
        <Suspense>
          <FalarConosco texto="Olá! Quero conhecer o Balcão PDV para a minha loja." className="w-full" />
        </Suspense>
      </div>
    </>
  );
}
