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
}: {
  value: FormaPagamento | null;
  onChange: (v: FormaPagamento) => void;
  disabled?: FormaPagamento[];
}) {
  return (
    <div role="radiogroup" aria-label="Forma de pagamento" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {FORMAS_PAGAMENTO.map(({ value: v, label, Icon }) => {
        const ativo = value === v;
        const off = disabled.includes(v);
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={ativo}
            disabled={off}
            onClick={() => onChange(v)}
            className={cn(
              "flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border bg-card text-[13px] font-medium transition-colors outline-none",
              "hover:border-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-40",
              ativo && "border-brand bg-brand-soft text-brand-soft-foreground ring-1 ring-brand hover:border-brand",
            )}
          >
            <Icon className={cn("size-5 text-muted-foreground", ativo && "text-brand")} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
