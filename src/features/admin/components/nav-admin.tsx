"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITENS = [
  { href: "/admin", label: "Lojas" },
  { href: "/admin/planos", label: "Planos" },
  { href: "/admin/configuracoes", label: "Configurações" },
];

export function NavAdmin() {
  const pathname = usePathname();
  const ativo = (href: string) => (href === "/admin" ? pathname === "/admin" || pathname.startsWith("/admin/lojas") : pathname.startsWith(href));
  return (
    <nav aria-label="Painel do administrador" className="flex gap-1 overflow-x-auto">
      {ITENS.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={ativo(i.href) ? "page" : undefined}
          className={cn(
            "rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            ativo(i.href) && "bg-secondary text-foreground",
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
