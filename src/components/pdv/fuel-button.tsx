import { FuelIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBRL, type Centavos } from "@/lib/money";
import { formatInteiro } from "@/lib/format";

/** Botão grande de combustível: preço por litro em destaque e nível do tanque. */
export function FuelButton({
  nome,
  precoLitro,
  tanque,
  capacidade,
  medido = true,
  selected,
  onSelect,
}: {
  nome: string;
  precoLitro: Centavos;
  /** litros no tanque, em milésimos */
  tanque: number;
  /** capacidade do tanque, em milésimos */
  capacidade: number;
  /** false enquanto o tanque nunca foi medido: mostra neutro, sem alerta */
  medido?: boolean;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const nivel = capacidade > 0 ? tanque / capacidade : 0;
  const baixo = medido && nivel < 0.15;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "group flex min-h-32 flex-col justify-between gap-3 rounded-2xl border bg-card p-4 text-left shadow-card transition-[border-color,background-color,box-shadow,transform] outline-none",
        "hover:border-foreground/20 active:scale-[0.99] focus-visible:ring-3 focus-visible:ring-ring/40",
        selected && "border-brand bg-brand-soft ring-1 ring-brand hover:border-brand",
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-[15px] font-semibold">{nome}</span>
        <FuelIcon className={cn("size-4 text-muted-foreground", selected && "text-brand")} />
      </span>
      <span className="flex items-baseline gap-1">
        <span className="num text-[28px] leading-none font-semibold tracking-tight">{formatBRL(precoLitro)}</span>
        <span className="text-sm text-muted-foreground">/L</span>
      </span>
      <span className="flex flex-col gap-1.5">
        <span className="h-1.5 overflow-hidden rounded-full bg-muted">
          <span
            className={cn("block h-full rounded-full bg-foreground/25", baixo && "bg-warning")}
            style={{ width: medido ? `${Math.round(Math.max(0, nivel) * 100)}%` : 0 }}
          />
        </span>
        <span className={cn("num text-xs text-muted-foreground", baixo && "font-medium text-warning")}>
          {!medido ? (
            "Tanque ainda não medido"
          ) : (
            <>
              {baixo ? "Tanque baixo · " : ""}
              {formatInteiro(Math.floor(tanque / 1000))} L no tanque
            </>
          )}
        </span>
      </span>
    </button>
  );
}
