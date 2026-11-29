import type { Metadata } from "next";
import { EmBreve } from "@/components/layout/em-breve";

export const metadata: Metadata = { title: "Produtos" };

export default function Page() {
  return <EmBreve titulo="Produtos" fase={3} ilustracao="caixa" descricao="Cadastro, entrada de mercadoria, ajuste de estoque e importação por CSV." />;
}
