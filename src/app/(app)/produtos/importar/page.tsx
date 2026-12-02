import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { ImportarPlanilha } from "@/features/produtos/components/importar";
import { exigirLoja, temPapel } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Importar planilha" };

export default function ImportarPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/produtos" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Produtos
      </Link>
      <PageHeader title="Importar planilha de produtos" description="Cadastre ou atualize muitos produtos de uma vez. Ou tudo entra, ou nada muda." />
      <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
        <Importar />
      </Suspense>
    </div>
  );
}

async function Importar() {
  const { loja } = await exigirLoja();
  if (!temPapel(loja.papel, "gerente")) {
    return <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">Só gerente ou dono importa produtos.</p>;
  }
  const supabase = await createClient();
  const [{ data: produtos }, { data: cfg }] = await Promise.all([
    supabase.from("produtos").select("nome, produto_codigos(codigo, removido_em)").eq("loja_id", loja.id).eq("combustivel", false),
    supabase.from("lojas").select("balanca_digitos_codigo").eq("id", loja.id).single(),
  ]);
  return (
    <ImportarPlanilha
      segmento={loja.segmento}
      digitosBalanca={cfg?.balanca_digitos_codigo ?? 4}
      existentes={(produtos ?? []).map((p) => ({ nome: p.nome, codigos: p.produto_codigos.filter((c) => !c.removido_em).map((c) => c.codigo) }))}
    />
  );
}
