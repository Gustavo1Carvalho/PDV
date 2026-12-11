"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useSyncExternalStore, useTransition } from "react";
import { CheckIcon, ChevronsUpDownIcon, CreditCardIcon, LogOutIcon, MenuIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, ShieldIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Kbd } from "@/components/shared/kbd";
import { Logo, LogoMark } from "@/components/shared/logo";
import { SuporteProvider } from "@/components/shared/suporte";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { sair } from "@/features/auth/actions";
import { trocarLoja } from "@/features/lojas/actions";
import { useHotkey } from "@/hooks/use-hotkey";
import { cn } from "@/lib/utils";
import { isAtivo, NAV_PRINCIPAL, NAV_SECUNDARIA, type NavItem } from "./nav";

const STORAGE_KEY = "balcao:sidebar-recolhida";
const listeners = new Set<() => void>();

function lerRecolhida() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Estado da barra lateral persistido no navegador (preferência de cada aparelho). */
function useSidebarRecolhida() {
  const recolhida = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    lerRecolhida,
    () => false,
  );
  const alternar = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, lerRecolhida() ? "0" : "1");
    } catch {}
    listeners.forEach((l) => l());
  }, []);
  return [recolhida, alternar] as const;
}

const PAPEL_NOME = { dono: "Dono", gerente: "Gerente", operador: "Operador" } as const;

export type ShellDados = {
  loja: { id: string; nome: string; segmentoNome: string };
  lojas: { id: string; nome: string; segmentoNome: string }[];
  usuario: { nome: string; email: string; papel: keyof typeof PAPEL_NOME };
  /** administrador do Balcão PDV (link para o painel) */
  admin: boolean;
  /** WhatsApp comercial do Balcão PDV, para "Avisar o suporte" na tela de erro */
  suporteWhatsapp?: string | null;
};

/**
 * faixa: aviso da assinatura no topo. bloqueio: tela que entra no lugar das
 * páginas quando a loja está bloqueada (menos em "Minha assinatura", para pagar).
 */
export function AppShell({
  dados,
  faixa,
  bloqueio,
  children,
}: {
  dados: ShellDados;
  faixa?: React.ReactNode;
  bloqueio?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [recolhida, alternar] = useSidebarRecolhida();
  // Loja travada ou bloqueada: nada de atalho ou botão para vender (a venda não abre).
  const bloqueada = Boolean(bloqueio);
  // F2 leva para a venda de qualquer tela; dentro da venda, a própria tela foca a busca.
  useHotkey("F2", () => {
    if (!bloqueada && !isAtivo(pathname, "/vender")) router.push("/vender");
  });

  return (
    <SuporteProvider value={dados.suporteWhatsapp ?? null}>
    <div className="flex min-h-dvh">
      {/* Barra lateral — desktop/tablet horizontal */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 md:flex print:hidden",
          recolhida ? "w-[68px]" : "w-60",
        )}
      >
        <div className={cn("flex h-14 items-center px-4", recolhida && "justify-center px-0")}>
          {recolhida ? <LogoMark className="size-7" /> : <Logo />}
        </div>

        <div className={cn("px-3 pb-2", recolhida && "px-2")}>
          <LojaSwitcher dados={dados} recolhida={recolhida} />
        </div>

        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 py-2" aria-label="Principal">
          {NAV_PRINCIPAL.map((item) => (
            <SidebarLink key={item.href} item={item} ativo={isAtivo(pathname, item.href)} recolhida={recolhida} />
          ))}
          <div className="my-2 h-px bg-sidebar-border" />
          {NAV_SECUNDARIA.map((item) => (
            <SidebarLink key={item.href} item={item} ativo={isAtivo(pathname, item.href)} recolhida={recolhida} />
          ))}
        </nav>

        <div className={cn("flex items-center gap-2 border-t border-sidebar-border p-3", recolhida && "flex-col")}>
          {!recolhida && <ThemeToggle />}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="ml-auto text-muted-foreground"
                onClick={alternar}
                aria-label={recolhida ? "Expandir menu" : "Recolher menu"}
              >
                {recolhida ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">{recolhida ? "Expandir menu" : "Recolher menu"}</TooltipContent>
          </Tooltip>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar dados={dados} bloqueada={bloqueada} />
        {faixa}
        <main className="flex-1 px-4 pt-6 pb-28 sm:px-6 md:pb-10 lg:px-10 print:p-0">
          {bloqueio && !isAtivo(pathname, "/assinatura") ? bloqueio : children}
        </main>
      </div>

      <BottomNav pathname={pathname} bloqueada={bloqueada} />
    </div>
    </SuporteProvider>
  );
}

function SidebarLink({ item, ativo, recolhida }: { item: NavItem; ativo: boolean; recolhida: boolean }) {
  const link = (
    <Link
      href={item.href}
      aria-current={ativo ? "page" : undefined}
      className={cn(
        "group flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm font-medium text-sidebar-foreground/80 transition-colors outline-none pointer-coarse:h-11",
        "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring",
        ativo && "bg-sidebar-accent text-sidebar-accent-foreground",
        recolhida && "justify-center px-0",
      )}
    >
      <item.Icon className={cn("size-[18px] shrink-0 text-muted-foreground", ativo && "text-brand")} />
      {!recolhida && <span className="truncate">{item.label}</span>}
    </Link>
  );
  if (!recolhida) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

function LojaSwitcher({ dados, recolhida }: { dados: ShellDados; recolhida: boolean }) {
  const { loja, lojas } = dados;
  const inicial = loja.nome.charAt(0).toUpperCase();
  const [trocando, startTransition] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg border border-sidebar-border bg-card p-2 text-left shadow-card transition-colors outline-none hover:border-foreground/15 focus-visible:ring-2 focus-visible:ring-sidebar-ring",
          recolhida && "justify-center border-transparent bg-transparent p-1 shadow-none",
        )}
        aria-label={`Loja: ${loja.nome}. Trocar de loja`}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-secondary text-xs font-semibold">{inicial}</span>
        {!recolhida && (
          <>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[13px] leading-tight font-medium">{loja.nome}</span>
              <span className="truncate text-[11px] text-muted-foreground">{loja.segmentoNome}</span>
            </span>
            <ChevronsUpDownIcon className="size-3.5 text-muted-foreground" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>Suas lojas</DropdownMenuLabel>
        {lojas.map((l) => (
          <DropdownMenuItem
            key={l.id}
            disabled={trocando}
            onSelect={() => {
              if (l.id === loja.id) return;
              // Carregamento completo depois de gravar a loja ativa (mesmo motivo da criação de loja).
              startTransition(async () => {
                // Intencional: router.push mantinha a tela antiga após gravar o cookie da loja.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                if (await trocarLoja(l.id)) window.location.assign("/painel");
              });
            }}
            className="flex items-center gap-2"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{l.nome}</span>
              <span className="truncate text-xs text-muted-foreground">{l.segmentoNome}</span>
            </span>
            {l.id === loja.id && <CheckIcon className="size-4 text-brand" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TopBar({ dados, bloqueada }: { dados: ShellDados; bloqueada: boolean }) {
  const { loja, usuario } = dados;
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b print:hidden bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-6 lg:px-10">
      <span className="md:hidden">
        <Logo compact />
      </span>
      <span className="truncate text-sm font-medium md:hidden">{loja.nome}</span>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        {!bloqueada && (
          <Button asChild size="sm" className="hidden sm:inline-flex">
            <Link href="/vender">
              Nova venda <Kbd>F2</Kbd>
            </Link>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            className="grid size-8 place-items-center rounded-full bg-secondary text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
            aria-label={`Conta de ${usuario.nome}`}
          >
            {usuario.nome.charAt(0).toUpperCase()}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="flex flex-col gap-1 font-normal">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-foreground">{usuario.nome}</span>
                <Badge variant="secondary">{PAPEL_NOME[usuario.papel]}</Badge>
              </span>
              <span className="truncate text-xs text-muted-foreground">{usuario.email}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {usuario.papel !== "operador" && (
              <DropdownMenuItem asChild>
                <Link href="/assinatura">
                  <CreditCardIcon /> Minha assinatura
                </Link>
              </DropdownMenuItem>
            )}
            {dados.admin && (
              <DropdownMenuItem asChild>
                <Link href="/admin">
                  <ShieldIcon /> Painel do administrador
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <form action={sair} className="w-full">
                <button type="submit" className="flex w-full items-center gap-2">
                  <LogOutIcon className="size-4" /> Sair
                </button>
              </form>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

function BottomNav({ pathname, bloqueada }: { pathname: string; bloqueada: boolean }) {
  const itens = NAV_PRINCIPAL.filter((i) => i.mobile);
  const resto = [...NAV_PRINCIPAL.filter((i) => !i.mobile), ...NAV_SECUNDARIA];
  const restoAtivo = resto.some((i) => isAtivo(pathname, i.href));

  return (
    <nav
      aria-label="Navegação"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden print:hidden"
    >
      <ul className="grid grid-cols-5">
        {itens.map((item) => {
          const ativo = isAtivo(pathname, item.href);
          const destaque = item.href === "/vender" && !bloqueada;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={ativo ? "page" : undefined}
                aria-label={destaque ? item.label : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground",
                  ativo && "text-foreground",
                )}
              >
                {destaque ? (
                  <span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground shadow-pop">
                    <item.Icon className="size-5" />
                  </span>
                ) : (
                  <item.Icon className={cn("size-5", ativo && "text-brand")} />
                )}
                {!destaque && item.label}
              </Link>
            </li>
          );
        })}
        <li>
          <Sheet>
            <SheetTrigger
              className={cn(
                "flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground",
                restoAtivo && "text-foreground",
              )}
            >
              <MenuIcon className={cn("size-5", restoAtivo && "text-brand")} />
              Mais
            </SheetTrigger>
            <SheetContent side="bottom" className="rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]">
              <SheetHeader>
                <SheetTitle>Mais opções</SheetTitle>
              </SheetHeader>
              <div className="grid grid-cols-3 gap-2 px-4">
                {resto.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex h-20 flex-col items-center justify-center gap-2 rounded-xl border bg-card text-xs font-medium",
                      isAtivo(pathname, item.href) && "border-brand bg-brand-soft",
                    )}
                  >
                    <item.Icon className="size-5 text-muted-foreground" />
                    {item.label}
                  </Link>
                ))}
              </div>
              <div className="flex justify-center px-4 pt-2">
                <ThemeToggle />
              </div>
            </SheetContent>
          </Sheet>
        </li>
      </ul>
    </nav>
  );
}
