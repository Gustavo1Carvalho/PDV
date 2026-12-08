import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { CarregandoAdmin } from "@/features/admin/components/carregando";
import { ConfigForm } from "@/features/admin/components/config-form";
import { getPainel } from "@/features/admin/queries";

export const metadata: Metadata = { title: "Configurações" };

export default function ConfigAdminPage() {
  return (
    <Suspense fallback={<CarregandoAdmin />}>
      <Config />
    </Suspense>
  );
}

async function Config() {
  const { config } = await getPainel();
  return (
    <>
      <PageHeader title="Configurações" description="Regras da cobrança e o WhatsApp comercial." className="mb-0" />
      <ConfigForm config={config} />
    </>
  );
}
