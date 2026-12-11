"use client";

import { BanknoteIcon, CreditCardIcon, NotebookPenIcon, QrCodeIcon, WalletCardsIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const FORMAS_PAGAMENTO = [
  { value: "pix", label: "Pix", Icon: QrCodeIcon },
  { value: "dinheiro", label: "Dinheiro", Icon: BanknoteIcon },
  { value: "debito", label: "Débito", Icon: WalletCardsIcon },
  { value: "credito", label: "Crédito", Icon: CreditCardIcon },
  { value: "prazo", label: "A prazo", Icon: NotebookPenIcon },
] as const;

export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number]["value"];

export function PaymentMethods({
  value,
  onChange,
  disabled = [],
  ocultar = [],
  atalhos = false,
}: {
  value: FormaPagamento | null;
  onChange: (v: FormaPagamento) => void;
  disabled?: FormaPagamento[];
  /** formas que nem aparecem (ex.: recebimento de fiado não aceita "a prazo") */
  ocultar?: FormaPagamento[];
  /** mostra o número da tecla de atalho (1 a 5) em cada forma */
  atalhos?: boolean;
}) {
  const formas = FORMAS_PAGAMENTO.filter((f) => !ocultar.includes(f.value));
  return (
    <div role="radiogroup" aria-label="Forma de pagamento" className={cn("grid gap-2", formas.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3 sm:grid-cols-5")}>
      {formas.map(({ value: v, label, Icon }, i) => {
        const ativo = value === v;
        const off = disabled.includes(v);
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={ativo}
            aria-keyshortcuts={atalhos ? String(i + 1) : undefined}
            data-forma={v}
            disabled={off}
            onClick={() => onChange(v)}
            className={cn(
              "relative flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border bg-card text-[13px] font-medium transition-colors outline-none",
              "hover:border-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-40",
              ativo && "border-brand bg-brand-soft text-brand-soft-foreground ring-1 ring-brand hover:border-brand",
            )}
          >
            {atalhos && (
              <span aria-hidden className="num absolute top-1 left-1.5 text-[10px] text-muted-foreground pointer-coarse:hidden">
                {i + 1}
              </span>
            )}
            <Icon className={cn("size-5 text-muted-foreground", ativo && "text-brand")} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
