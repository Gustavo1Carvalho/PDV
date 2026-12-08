import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { ProdutosGestao } from "@/features/produtos/components/produtos-gestao";
import { getGestaoProdutos } from "@/features/produtos/queries";
import { exigirLoja, temPapel } from "@/lib/auth";

export const metadata: Metadata = { title: "Produtos" };

export default function ProdutosPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<Carregando />}>
        <Produtos />
      </Suspense>
    </div>
  );
}

async function Produtos() {
  const { loja } = await exigirLoja();
  // Operador vê o catálogo e o estoque, sem custo e sem ações. O banco garante
  // o mesmo: custo e movimentos de estoque só para gerente e dono.
  const gerente = temPapel(loja.papel, "gerente");
  const dados = await getGestaoProdutos(loja.id, gerente);

  return (
    <>
      <PageHeader
        title="Produtos"
        description={
          gerente
            ? "Cadastro, preços e estoque. O estoque muda por entrada de mercadoria, contagem ou ajuste, e tudo fica no histórico."
            : "Catálogo e estoque da loja."
        }
      />
      <ProdutosGestao
        produtos={dados.produtos}
        categorias={dados.categorias}
        tanques={dados.tanques}
        podeEditar={gerente}
        veCusto={gerente}
        digitosBalanca={dados.balanca.digitosCodigo}
        mostrarBalanca={loja.segmento === "comercio"}
        segmento={loja.segmento}
      />
    </>
  );
}

function Carregando() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-10 w-full rounded-lg" />
      <Skeleton className="h-96 rounded-2xl" />
    </div>
  );
}
