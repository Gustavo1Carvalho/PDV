"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FuelButton } from "@/components/pdv/fuel-button";
import { CurrencyInput } from "@/components/shared/currency-input";
import { QuantityInput } from "@/components/shared/quantity-input";
import { formatBRL, totalItem } from "@/lib/money";
import { formatQuantidade } from "@/lib/quantity";
import { cn } from "@/lib/utils";
import { litrosDoValor } from "../carrinho";
import type { BicoVenda, ProdutoVenda } from "../tipos";

export type Medida = { valorCentavos: number } | { litros: number };

/** Botões grandes de combustível + venda por valor ou por litros, escolhendo o bico. */
export function PainelCombustivel({
  combustiveis,
  bicos,
  onAdicionar,
}: {
  combustiveis: ProdutoVenda[];
  bicos: BicoVenda[];
  onAdicionar: (p: ProdutoVenda, bico: BicoVenda, medida: Medida) => void;
}) {
  const [selecionado, setSelecionado] = useState<string | null>(combustiveis[0]?.id ?? null);
  const [modo, setModo] = useState<"valor" | "litros">("valor");
  const [valor, setValor] = useState(0);
  const [litros, setLitros] = useState(0);
  const [bicoId, setBicoId] = useState<string | null>(null);

  const comb = combustiveis.find((c) => c.id === selecionado) ?? null;
  const bicosDoComb = bicos.filter((b) => b.produtoId === selecionado);
  const bico = bicosDoComb.find((b) => b.id === bicoId) ?? bicosDoComb[0] ?? null;

  const litrosCalc = comb ? (modo === "valor" ? (valor > 0 ? litrosDoValor(valor, comb.preco) : 0) : litros) : 0;
  const totalCalc = comb ? (modo === "valor" ? valor : totalItem(comb.preco, litros)) : 0;
  const pode = !!comb && !!bico && litrosCalc > 0;

  function adicionar() {
    if (!pode || !comb || !bico) return;
    onAdicionar(comb, bico, modo === "valor" ? { valorCentavos: valor } : { litros });
    setValor(0);
    setLitros(0);
  }

  if (!combustiveis.length) return null;

  return (
    <section className="@container flex flex-col gap-3 rounded-2xl border bg-muted/40 p-3" aria-label="Combustíveis">
      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
        {combustiveis.map((c) => {
          const b = bicos.find((x) => x.produtoId === c.id);
          return (
            <FuelButton
              key={c.id}
              nome={c.nome}
              precoLitro={c.preco}
              tanque={b?.tanqueEstoque ?? 0}
              capacidade={b?.tanqueCapacidade ?? 0}
              medido={b?.tanqueMedido ?? false}
              selected={selecionado === c.id}
              onSelect={() => {
                setSelecionado(c.id);
                setBicoId(null);
              }}
            />
          );
        })}
      </div>

      {comb && (
        <form
          // Pela largura do painel (não da tela): no tablet, com o carrinho ao lado,
          // o painel é estreito e os campos quebram em duas linhas.
          className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-3 rounded-xl border bg-card p-3 @xl:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            adicionar();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label>Vender por</Label>
            <div role="radiogroup" aria-label="Vender por" className="flex h-11 rounded-lg border bg-muted/60 p-0.5 text-sm font-medium">
              {(["valor", "litros"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={modo === m}
                  onClick={() => setModo(m)}
                  className={cn("rounded-md px-4 text-muted-foreground", modo === m && "bg-card text-foreground shadow-card")}
                >
                  {m === "valor" ? "R$" : "Litros"}
                </button>
              ))}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="abastecimento">
              {modo === "valor" ? "Valor" : "Litros"}
              <span className="num font-normal text-muted-foreground">
                {" "}= {modo === "valor" ? formatQuantidade(litrosCalc, "L") : formatBRL(totalCalc)}
              </span>
            </Label>
            {modo === "valor" ? (
              <CurrencyInput id="abastecimento" value={valor} onChange={setValor} className="h-11 text-base" />
            ) : (
              <QuantityInput key={comb.id} id="abastecimento" unidade="L" value={litros} onChange={setLitros} className="h-11 text-base" />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Bico</Label>
            <Select value={bico?.id ?? ""} onValueChange={setBicoId}>
              <SelectTrigger className="h-11 w-24" aria-label="Bico">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {bicosDoComb.map((b) => (
                  <SelectItem key={b.id} value={b.id}>Bico {b.numero}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" size="lg" disabled={!pode}>
            Adicionar
          </Button>
        </form>
      )}
    </section>
  );
}
