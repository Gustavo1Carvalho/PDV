"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { FiltrosClientes, SituacaoCliente } from "../queries";

const SITUACOES: { id: SituacaoCliente; rotulo: string }[] = [
  { id: "ativos", rotulo: "Ativos" },
  { id: "devendo", rotulo: "Devendo" },
  { id: "atrasados", rotulo: "30+ dias sem pagar" },
  { id: "inativos", rotulo: "Inativos" },
];

/** Busca e situação da lista de clientes. Ficam na URL. */
export function FiltrosClientes({ filtros }: { filtros: FiltrosClientes }) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const [busca, setBusca] = useState(filtros.busca);
  const primeira = useRef(true);

  function ir(f: Partial<FiltrosClientes>) {
    const n = { ...filtros, busca, pagina: 0, ...f };
    const qs = new URLSearchParams();
    if (n.busca.trim()) qs.set("busca", n.busca.trim());
    if (n.situacao !== "ativos") qs.set("situacao", n.situacao);
    const s = qs.toString();
    startTransition(() => router.replace(s ? `/clientes?${s}` : "/clientes", { scroll: false }));
  }

  // Busca enquanto digita (espera a pessoa parar um instante).
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const t = setTimeout(() => ir({ busca }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);

  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={pendente}>
      <div className="relative w-full sm:w-80">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, telefone ou CPF/CNPJ" className="pl-9" aria-label="Buscar cliente" />
      </div>
      <div role="radiogroup" aria-label="Situação" className="flex rounded-lg border bg-muted/60 p-0.5 text-sm font-medium">
        {SITUACOES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={filtros.situacao === s.id}
            onClick={() => ir({ situacao: s.id })}
            className={cn("rounded-md px-3 py-1.5 text-muted-foreground pointer-coarse:py-2.5", filtros.situacao === s.id && "bg-card text-foreground shadow-card")}
          >
            {s.rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}
