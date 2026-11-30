import type { Metadata } from "next";
import { Suspense } from "react";
import { LogOutIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/shared/logo";
import { sair } from "@/features/auth/actions";
import { CriarLojaForm } from "@/features/lojas/components/criar-loja-form";
import { getContexto } from "@/lib/auth";

export const metadata: Metadata = { title: "Criar sua loja" };

export default function OnboardingPage() {
  return (
    <div className="min-h-dvh">
      <header className="flex h-16 items-center justify-between px-6 sm:px-10">
        <Logo />
        <form action={sair}>
          <Button variant="ghost" size="sm" type="submit">
            <LogOutIcon /> Sair
          </Button>
        </form>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-8 px-6 pt-6 pb-16">
        <Suspense fallback={<Skeleton className="h-16 w-2/3" />}>
          <Saudacao />
        </Suspense>
        <CriarLojaForm />
      </main>
    </div>
  );
}

async function Saudacao() {
  const ctx = await getContexto();
  const primeiroNome = ctx.nome.split(" ")[0];
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-3xl font-semibold tracking-tight">
        {ctx.lojas.length ? "Criar outra loja" : `Boas-vindas, ${primeiroNome}! Vamos montar sua loja.`}
      </h1>
      <p className="text-pretty text-muted-foreground">
        Leva um minuto. O teste grátis de 14 dias começa agora e as telas se adaptam ao seu tipo de negócio.
      </p>
    </div>
  );
}
