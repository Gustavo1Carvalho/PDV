import type { Metadata } from "next";
import { EmBreve } from "@/components/layout/em-breve";

export const metadata: Metadata = { title: "Clientes" };

export default function Page() {
  return <EmBreve titulo="Clientes" fase={3} ilustracao="busca" descricao="Cadastro de clientes e contas a receber (fiado), com baixa por forma de recebimento." />;
}
