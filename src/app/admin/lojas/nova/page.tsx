import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { CarregandoAdmin } from "@/features/admin/components/carregando";
import { CadastroLoja } from "@/features/admin/components/cadastro-loja";
import { getPlanosAdmin } from "@/features/admin/queries";
import { diaSP } from "@/lib/format";

export const metadata: Metadata = { title: "Cadastrar loja" };

export default function NovaLojaPage() {
  return (
    <Suspense fallback={<CarregandoAdmin />}>
      <Cadastro />
    </Suspense>
  );
}

async function Cadastro() {
  const { planos } = await getPlanosAdmin();
  return (
    <>
      <PageHeader
        title="Cadastrar loja"
        description="A loja já nasce com o catálogo de exemplo do segmento. No fim, você manda o link de acesso para o dono pelo WhatsApp."
        className="mb-0"
      />
      <CadastroLoja planos={planos.filter((p) => p.ativo)} hoje={diaSP()} />
    </>
  );
}
