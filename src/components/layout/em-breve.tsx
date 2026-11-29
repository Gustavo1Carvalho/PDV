import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "./page-header";

/** Tela provisória das seções que chegam em fases seguintes. */
export function EmBreve({
  titulo,
  fase,
  descricao,
  ilustracao = "caixa",
}: {
  titulo: string;
  fase: number;
  descricao: string;
  ilustracao?: "carrinho" | "cupom" | "caixa" | "busca";
}) {
  return (
    <>
      <PageHeader title={titulo} />
      <div className="rounded-2xl border border-dashed bg-card/50">
        <EmptyState illustration={ilustracao} title={`Chega na Fase ${fase}`} description={descricao} className="py-16" />
      </div>
    </>
  );
}
