import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/page-header";
import { MiniPdv } from "@/app/design/_components/mini-pdv";

export const metadata: Metadata = { title: "Vender" };

export default function VenderPage() {
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Vender"
        description="Protótipo visual. A venda de verdade (caixa, estoque e cupom) chega na Fase 2."
        actions={<Badge variant="secondary">Protótipo</Badge>}
      />
      <MiniPdv />
    </div>
  );
}
