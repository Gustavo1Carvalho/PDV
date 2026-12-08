import { Badge } from "@/components/ui/badge";
import { formatData } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Mensalidade } from "../queries";
import { FORMA_PAGAMENTO_NOME, STATUS_NOME, STATUS_TOM, type StatusLoja } from "../situacao";

const TOM = {
  positivo: "bg-positive-soft text-positive",
  aviso: "bg-warning-soft text-warning",
  negativo: "bg-negative-soft text-negative",
  neutro: "",
} as const;

/** Selo da situação da loja (em dia, vencida, bloqueada…). */
export function SeloSituacao({ status, className }: { status: StatusLoja; className?: string }) {
  return (
    <Badge variant="secondary" className={cn(TOM[STATUS_TOM[status]], className)}>
      {STATUS_NOME[status]}
    </Badge>
  );
}

/** Situação de uma mensalidade: paga (data, forma, comprovante), em aberto, vencida ou cancelada. */
export function SituacaoMensalidade({ m, hoje }: { m: Mensalidade; hoje: string }) {
  if (m.status === "paga")
    return (
      <span className="flex flex-col items-end gap-0.5">
        <Badge variant="secondary" className="bg-positive-soft text-positive">
          Paga
        </Badge>
        {m.paga_em && (
          <span className="text-xs text-muted-foreground">
            {formatData(m.paga_em)}
            {m.forma && ` · ${FORMA_PAGAMENTO_NOME[m.forma] ?? m.forma}`}
          </span>
        )}
        {m.comprovante_url && (
          <a href={m.comprovante_url} target="_blank" rel="noopener noreferrer" className="text-xs underline underline-offset-4">
            Comprovante
          </a>
        )}
      </span>
    );
  if (m.status === "cancelada") return <Badge variant="outline">Cancelada</Badge>;
  return m.vencimento < hoje ? (
    <Badge variant="secondary" className="bg-negative-soft text-negative">
      Vencida
    </Badge>
  ) : (
    <Badge variant="outline">Em aberto</Badge>
  );
}
