import { MessageCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { linkCobranca, mensagemCobranca } from "../cobranca";

/**
 * "Cobrar pelo WhatsApp": abre o WhatsApp do cliente com a mensagem pronta
 * (nome, loja, saldo e, se houver, a chave Pix). Sem telefone, explica.
 */
export function CobrarWhatsapp({
  cliente,
  loja,
  chavePix,
  compacto = false,
  className,
}: {
  cliente: { nome: string; telefone: string | null; saldo: number };
  loja: string;
  chavePix: string | null;
  /** na lista de clientes: botão pequeno "Cobrar" */
  compacto?: boolean;
  className?: string;
}) {
  if (cliente.saldo <= 0) return null;
  const href = linkCobranca(cliente.telefone, mensagemCobranca({ cliente: cliente.nome, loja, saldo: cliente.saldo, chavePix }));
  const rotulo = `Cobrar ${cliente.nome} pelo WhatsApp`;

  if (!href) {
    return compacto ? (
      <span className={cn("text-xs text-muted-foreground", className)}>sem telefone</span>
    ) : (
      <span className={cn("flex h-9 items-center text-sm text-muted-foreground", className)}>Cadastre o telefone para cobrar pelo WhatsApp</span>
    );
  }
  return (
    <Button asChild variant="outline" size={compacto ? "sm" : "default"} className={className}>
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={rotulo}>
        <MessageCircleIcon />
        {/* no celular, na lista, fica só o ícone (o nome do botão continua no aria-label) */}
        {compacto ? <span className="max-sm:sr-only">Cobrar</span> : "Cobrar pelo WhatsApp"}
      </a>
    </Button>
  );
}
