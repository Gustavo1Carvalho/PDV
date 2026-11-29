import type { Metadata } from "next";
import { EmBreve } from "@/components/layout/em-breve";

export const metadata: Metadata = { title: "Caixa" };

export default function Page() {
  return <EmBreve titulo="Caixa" fase={2} ilustracao="cupom" descricao="Abertura com fundo de troco, sangria, suprimento, recebimento de fiado e fechamento com conferência." />;
}
