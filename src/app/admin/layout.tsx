import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LogOutIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { NavAdmin } from "@/features/admin/components/nav-admin";
import { sair } from "@/features/auth/actions";
import { exigirAdminSaas, getContexto } from "@/lib/auth";

export const metadata: Metadata = { title: { default: "Painel do administrador", template: "%s · Painel do administrador" }, robots: { index: false } };

/** Painel do administrador do Balcão PDV: só quem está em saas_admins (os outros recebem 404). */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Painel>{children}</Painel>
    </Suspense>
  );
}

async function Painel({ children }: { children: React.ReactNode }) {
  await exigirAdminSaas();
  const ctx = await getContexto();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link href="/admin" className="flex shrink-0 items-center gap-2" aria-label="Painel do administrador">
            <Logo compact />
            <span className="hidden text-sm font-medium lg:inline">Painel do administrador</span>
          </Link>
          <NavAdmin />
          <div className="ml-auto flex items-center gap-1">
            {ctx.lojas.length > 0 && (
              <Button asChild variant="ghost" size="sm" className="hidden text-muted-foreground sm:inline-flex">
                <Link href="/painel">Voltar ao sistema</Link>
              </Button>
            )}
            <ThemeToggle />
            <form action={sair}>
              <Button type="submit" variant="ghost" size="icon-sm" aria-label="Sair">
                <LogOutIcon />
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-6 pb-16 sm:px-6">{children}</main>
    </div>
  );
}

function Carregando() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-20 sm:px-6">
      <Skeleton className="h-9 w-64" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-96 rounded-2xl" />
    </div>
  );
}
