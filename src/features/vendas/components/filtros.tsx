"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { somarDias } from "@/lib/format";
import { FORMA_NOME, FORMAS } from "@/lib/pagamentos";
import { cn } from "@/lib/utils";
import type { FiltrosVendas } from "../queries";

const TODOS = "__todos__";

type Opcao = { id: string; nome: string };

/** Filtros da lista de vendas. Ficam na URL (dá para recarregar e compartilhar). */
export function FiltrosVendas({
  filtros,
  hoje,
  operadores,
  clientes,
}: {
  filtros: FiltrosVendas;
  hoje: string;
  /** vazio para o operador (ele vê só as próprias vendas) */
  operadores: Opcao[];
  clientes: Opcao[];
}) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();

  const periodos = [
    { id: "hoje", rotulo: "Hoje", de: hoje, ate: hoje },
    { id: "ontem", rotulo: "Ontem", de: somarDias(hoje, -1), ate: somarDias(hoje, -1) },
    { id: "7", rotulo: "7 dias", de: somarDias(hoje, -6), ate: hoje },
    { id: "30", rotulo: "30 dias", de: somarDias(hoje, -29), ate: hoje },
  ];
  const ativo = periodos.find((p) => p.de === filtros.de && p.ate === filtros.ate)?.id ?? "outro";
  const [personalizado, setPersonalizado] = useState(ativo === "outro");

  function ir(mudar: Partial<FiltrosVendas>) {
    const f = { ...filtros, pagina: 0, ...mudar };
    const qs = new URLSearchParams();
    if (f.de !== hoje || f.ate !== hoje) {
      qs.set("de", f.de);
      qs.set("ate", f.ate);
    }
    if (f.operador) qs.set("operador", f.operador);
    if (f.forma) qs.set("forma", f.forma);
    if (f.cliente) qs.set("cliente", f.cliente);
    if (f.situacao) qs.set("situacao", f.situacao);
    if (f.pagina) qs.set("pagina", String(f.pagina));
    const s = qs.toString();
    startTransition(() => router.push(s ? `/vendas?${s}` : "/vendas", { scroll: false }));
  }

  const algumFiltro = !!(filtros.operador || filtros.forma || filtros.cliente || filtros.situacao);

  return (
    <div className="flex flex-col gap-3" aria-busy={pendente}>
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Período" className="flex rounded-lg border bg-muted/60 p-0.5 text-sm font-medium">
          {periodos.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={!personalizado && ativo === p.id}
              onClick={() => {
                setPersonalizado(false);
                ir({ de: p.de, ate: p.ate });
              }}
              className={cn(
                "rounded-md px-3 py-1.5 text-muted-foreground pointer-coarse:py-2.5",
                !personalizado && ativo === p.id && "bg-card text-foreground shadow-card",
              )}
            >
              {p.rotulo}
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={personalizado}
            onClick={() => setPersonalizado(true)}
            className={cn("rounded-md px-3 py-1.5 text-muted-foreground pointer-coarse:py-2.5", personalizado && "bg-card text-foreground shadow-card")}
          >
            Período
          </button>
        </div>
        {personalizado && (
          <div className="flex items-center gap-2 text-sm">
            <Input
              type="date"
              aria-label="De"
              value={filtros.de}
              max={hoje}
              onChange={(e) => e.target.value && ir({ de: e.target.value, ate: e.target.value > filtros.ate ? e.target.value : filtros.ate })}
              className="w-auto"
            />
            <span className="text-muted-foreground">até</span>
            <Input
              type="date"
              aria-label="Até"
              value={filtros.ate}
              min={filtros.de}
              max={hoje}
              onChange={(e) => e.target.value && ir({ ate: e.target.value })}
              className="w-auto"
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {operadores.length > 0 && (
          <Filtro
            rotulo="Operador"
            todos="Todos os operadores"
            valor={filtros.operador}
            opcoes={operadores.map((o) => ({ valor: o.id, rotulo: o.nome }))}
            onChange={(v) => ir({ operador: v })}
          />
        )}
        <Filtro
          rotulo="Forma de pagamento"
          todos="Todas as formas"
          valor={filtros.forma}
          opcoes={FORMAS.map((f) => ({ valor: f, rotulo: FORMA_NOME[f] }))}
          onChange={(v) => ir({ forma: v as FiltrosVendas["forma"] })}
        />
        {clientes.length > 0 && (
          <Filtro
            rotulo="Cliente"
            todos="Todos os clientes"
            valor={filtros.cliente}
            opcoes={clientes.map((c) => ({ valor: c.id, rotulo: c.nome }))}
            onChange={(v) => ir({ cliente: v })}
          />
        )}
        <Filtro
          rotulo="Situação"
          todos="Concluídas e canceladas"
          valor={filtros.situacao}
          opcoes={[
            { valor: "concluida", rotulo: "Só concluídas" },
            { valor: "cancelada", rotulo: "Só canceladas" },
          ]}
          onChange={(v) => ir({ situacao: v as FiltrosVendas["situacao"] })}
        />
        {algumFiltro && (
          <Button variant="ghost" size="sm" onClick={() => ir({ operador: null, forma: null, cliente: null, situacao: null })}>
            <XIcon /> Limpar filtros
          </Button>
        )}
      </div>
    </div>
  );
}

function Filtro({
  rotulo,
  todos,
  valor,
  opcoes,
  onChange,
}: {
  rotulo: string;
  todos: string;
  valor: string | null;
  opcoes: { valor: string; rotulo: string }[];
  onChange: (v: string | null) => void;
}) {
  return (
    <Select value={valor ?? TODOS} onValueChange={(v) => onChange(v === TODOS ? null : v)}>
      <SelectTrigger aria-label={rotulo} className={cn("w-auto min-w-40", valor && "border-foreground/30")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS}>{todos}</SelectItem>
        {opcoes.map((o) => (
          <SelectItem key={o.valor} value={o.valor}>
            {o.rotulo}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
