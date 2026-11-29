import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/shared/logo";

// Provisório: a landing page de vendas chega na Fase 5.
export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-8 px-6 py-16">
      <Logo />
      <div className="flex flex-col gap-3">
        <h1 className="text-4xl font-semibold tracking-tight">Ponto de venda para quem vive no balcão.</h1>
        <p className="text-lg text-pretty text-muted-foreground">
          Comércio, posto de combustível e distribuidora de bebidas, num sistema só. Em construção.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/design">
            Ver sistema de design <ArrowRightIcon />
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/painel">Abrir o app</Link>
        </Button>
      </div>
    </main>
  );
}
