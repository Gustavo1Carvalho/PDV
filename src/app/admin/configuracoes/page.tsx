import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AvisosAsaas, StatusAsaasCard } from "@/features/admin/components/asaas";
import { CarregandoAdmin } from "@/features/admin/components/carregando";
import { ConfigForm } from "@/features/admin/components/config-form";
import { getAsaasAdmin, getPainel } from "@/features/admin/queries";
import { statusAsaas } from "@/lib/asaas/servidor";

export const metadata: Metadata = { title: "Configurações" };

export default function ConfigAdminPage() {
  return (
    <Suspense fallback={<CarregandoAdmin />}>
      <Config />
    </Suspense>
  );
}

async function Config() {
  const [{ config }, asaas, status] = await Promise.all([getPainel(), getAsaasAdmin(), statusAsaas()]);
  return (
    <>
      <PageHeader title="Configurações" description="Regras da cobrança, multa e juros, WhatsApp comercial e pagamentos pelo Asaas." className="mb-0" />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,42rem)_minmax(0,1fr)]">
        <ConfigForm config={config} multaJuros={asaas.config} />
        <div className="flex flex-col gap-6">
          <StatusAsaasCard s={status} />
          <AvisosAsaas eventos={asaas.eventos} />
        </div>
      </div>
    </>
  );
}
