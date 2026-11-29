import type { Metadata } from "next";
import { EmBreve } from "@/components/layout/em-breve";

export const metadata: Metadata = { title: "Vendas" };

export default function Page() {
  return <EmBreve titulo="Vendas" fase={3} ilustracao="cupom" descricao="Histórico por dia com filtros, detalhe da venda e cancelamento com motivo." />;
}
