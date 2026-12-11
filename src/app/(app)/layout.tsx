import { Suspense } from "react";
import { AppShell, type ShellDados } from "@/components/layout/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { FaixaAssinatura, TelaBloqueio } from "@/features/assinatura/components/aviso";
import { getSituacao } from "@/features/assinatura/queries";
import { ehAdminSaas, exigirLoja, temPapel } from "@/lib/auth";
import { SEGMENTO_INFO } from "@/lib/segmentos";

/**
 * O layout em si é estático (entra no "shell" pré-renderizado). A sessão é
 * lida dentro do <Suspense>, como exige o Cache Components.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<ShellCarregando />}>
      <ShellComDados>{children}</ShellComDados>
    </Suspense>
  );
}

async function ShellComDados({ children }: { children: React.ReactNode }) {
  const { loja, lojas, nome, usuario } = await exigirLoja();
  const [situacao, admin] = await Promise.all([getSituacao(loja.id), ehAdminSaas().catch(() => false)]); // o link do admin não vale derrubar a tela
  const podeVerAssinatura = temPapel(loja.papel, "gerente");

  const dados: ShellDados = {
    loja: {
      id: loja.id,
      nome: loja.nome,
      segmentoNome: SEGMENTO_INFO[loja.segmento].nome,
    },
    lojas: lojas.map((l) => ({ id: l.id, nome: l.nome, segmentoNome: SEGMENTO_INFO[l.segmento].nome })),
    usuario: { nome, email: usuario.email, papel: loja.papel },
    admin,
    suporteWhatsapp: situacao.whatsapp ?? null,
  };
  return (
    <AppShell
      dados={dados}
      faixa={<FaixaAssinatura situacao={situacao} podeVerAssinatura={podeVerAssinatura} />}
      bloqueio={situacao.operante ? null : <TelaBloqueio situacao={situacao} podeVerAssinatura={podeVerAssinatura} loja={loja.nome} />}
    >
      {children}
    </AppShell>
  );
}

function ShellCarregando() {
  return (
    <div className="flex min-h-dvh">
      <div className="hidden w-60 shrink-0 flex-col gap-3 border-r bg-sidebar p-4 md:flex">
        <Skeleton className="h-7 w-32" />
        <Skeleton className="h-12 w-full" />
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
      <div className="flex flex-1 flex-col gap-6 p-6 lg:p-10">
        <Skeleton className="h-9 w-72" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    </div>
  );
}
