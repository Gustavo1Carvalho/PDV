import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LogOutIcon, StoreIcon, UserXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/shared/logo";
import { sair } from "@/features/auth/actions";
import { meusAcessosDesativados } from "@/features/equipe/queries";
import { FalarConosco } from "@/features/assinatura/components/falar-conosco";
import { ehAdminSaas, getContexto } from "@/lib/auth";

export const metadata: Metadata = { title: "Sua loja" };

/**
 * Quem entrou e não tem loja. Não existe mais criar loja por conta própria: o
 * Balcão PDV cadastra a loja e manda o link de acesso ao dono.
 */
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
          <Conteudo />
        </Suspense>
      </main>
    </div>
  );
}

async function Conteudo() {
  const ctx = await getContexto();
  if (ctx.lojas.length) redirect("/painel");
  if (await ehAdminSaas().catch(() => false)) redirect("/admin");

  // Funcionário desativado, sem outra loja
  const desativadas = await meusAcessosDesativados();
  if (desativadas.length) return <AcessoDesativado lojas={desativadas} />;

  const primeiroNome = ctx.nome.split(" ")[0];
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-start gap-5 pt-10">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <StoreIcon className="size-6" aria-hidden />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{primeiroNome}, sua conta ainda não tem loja.</h1>
        <p className="text-pretty text-muted-foreground">
          Recebeu um link de acesso do Balcão PDV ou da sua loja? Abra o link de novo: é ele que liga a loja à sua conta.
        </p>
        <p className="text-pretty text-muted-foreground">Quer usar o Balcão PDV na sua loja? Fale com a gente.</p>
      </div>
      <div className="flex w-full flex-col gap-2 sm:flex-row">
        <FalarConosco texto="Olá! Quero conhecer o Balcão PDV para a minha loja." />
        <form action={sair}>
          <Button type="submit" variant="outline" className="w-full sm:w-auto">
            <LogOutIcon /> Sair
          </Button>
        </form>
      </div>
    </div>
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
      <form action={sair}>
        <Button type="submit" className="w-full sm:w-auto">
          <LogOutIcon /> Sair
        </Button>
      </form>
    </div>
  );
}
