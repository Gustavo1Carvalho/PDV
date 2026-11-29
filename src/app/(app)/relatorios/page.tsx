import type { Metadata } from "next";
import { EmBreve } from "@/components/layout/em-breve";

export const metadata: Metadata = { title: "Relatórios" };

export default function Page() {
  return <EmBreve titulo="Relatórios" fase={4} ilustracao="cupom" descricao="Faturamento, lucro, formas de pagamento, horário de pico e muito mais, mês a mês." />;
}
