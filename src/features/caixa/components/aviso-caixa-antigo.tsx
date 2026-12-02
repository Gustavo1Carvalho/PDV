import Link from "next/link";
import { TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDiaHora } from "@/lib/format";

/** Caixa do próprio operador aberto desde um dia anterior: pede para fechar. */
export function AvisoCaixaAntigo({ abertoEm, comLink = true }: { abertoEm: string; comLink?: boolean }) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-2xl border border-warning/40 bg-warning-soft p-3 text-sm">
      <TriangleAlertIcon className="size-5 shrink-0 text-warning" />
      <p className="min-w-0 flex-1">
        <span className="font-medium">Seu caixa está aberto desde <span className="num">{formatDiaHora(abertoEm)}</span>.</span>{" "}
        <span className="text-muted-foreground">Feche o caixa para conferir o dinheiro e começar o dia certo.</span>
      </p>
      {comLink && (
        <Button asChild size="sm" variant="outline" className="shrink-0">
          <Link href="/caixa">Fechar caixa</Link>
        </Button>
      )}
    </div>
  );
}
