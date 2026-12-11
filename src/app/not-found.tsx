import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NaoEncontrada() {
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <p className="font-mono text-sm text-muted-foreground">404</p>
      <h1 className="text-xl font-semibold">Página não encontrada</h1>
      <p className="text-muted-foreground">O endereço pode estar errado ou a página mudou de lugar.</p>
      <Button size="lg" asChild>
        <Link href="/painel">Ir para o painel</Link>
      </Button>
    </div>
  );
}
