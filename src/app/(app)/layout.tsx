import { AppShell, type LojaResumo } from "@/components/layout/app-shell";

// Etapa 1A: loja fixa de demonstração. Na 1B vem do Supabase (sessão + loja ativa).
const LOJA_DEMO: LojaResumo = {
  nome: "Posto Estrela do Sul",
  segmento: "Posto de combustível",
  caixaAberto: true,
  operador: "Ana Souza",
};

export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell loja={LOJA_DEMO}>{children}</AppShell>;
}
