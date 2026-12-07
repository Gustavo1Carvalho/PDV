import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LogOutIcon, UserXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/shared/logo";
import { sair } from "@/features/auth/actions";
import { meusAcessosDesativados } from "@/features/equipe/queries";
import { CriarLojaForm } from "@/features/lojas/components/criar-loja-form";
import { getContexto } from "@/lib/auth";

export const metadata: Metadata = { title: "Criar sua loja" };

export default function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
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
          <Conteudo searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Conteudo({ searchParams }: Pick<PageProps<"/onboarding">, "searchParams">) {
  const [ctx, { nova }] = await Promise.all([getContexto(), searchParams]);

  // Funcionário desativado, sem outra loja: explica antes de oferecer "criar loja".
  if (!ctx.lojas.length && nova !== "1") {
    const desativadas = await meusAcessosDesativados();
    if (desativadas.length) return <AcessoDesativado lojas={desativadas} />;
  }

  const primeiroNome = ctx.nome.split(" ")[0];
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          {ctx.lojas.length ? "Criar outra loja" : `Boas-vindas, ${primeiroNome}! Vamos montar sua loja.`}
        </h1>
        <p className="text-pretty text-muted-foreground">
          Leva um minuto. O teste grátis de 14 dias começa agora e as telas se adaptam ao seu tipo de negócio.
        </p>
      </div>
      <CriarLojaForm />
    </>
  );
}

const juntar = (nomes: string[]) => (nomes.length < 2 ? nomes[0] : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`);

function AcessoDesativado({ lojas }: { lojas: string[] }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-start gap-5 pt-10">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <UserXIcon className="size-6" aria-hidden />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          Seu acesso {lojas.length > 1 ? "às lojas" : "à"} {juntar(lojas)} foi desativado.
        </h1>
        <p className="text-pretty text-muted-foreground">Fale com o responsável da loja.</p>
      </div>
      <div className="flex w-full flex-col gap-2 sm:flex-row-reverse sm:justify-end">
        <form action={sair}>
          <Button type="submit" className="w-full sm:w-auto">
            <LogOutIcon /> Sair
          </Button>
        </form>
        <Button asChild variant="ghost" size="sm" className="self-center text-muted-foreground">
          <Link href="/onboarding?nova=1">Quero criar minha própria loja</Link>
        </Button>
      </div>
    </div>
  );
}
