import type { Metadata } from "next";
import { EmBreve } from "@/components/layout/em-breve";

export const metadata: Metadata = { title: "Configurações" };

export default function Page() {
  return <EmBreve titulo="Configurações" fase={3} ilustracao="caixa" descricao="Dados da loja, funcionários, permissões e convites por e-mail." />;
}
