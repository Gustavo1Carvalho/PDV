import { MessageCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getContatoComercial } from "../queries";
import { linkWhatsapp } from "../situacao";

/** Botão "Falar com o Balcão PDV" pelo WhatsApp comercial (some se não estiver configurado). */
export async function FalarConosco({ texto, className }: { texto: string; className?: string }) {
  const zap = linkWhatsapp(await getContatoComercial(), texto);
  if (!zap) return null;
  return (
    <Button asChild className={className}>
      <a href={zap} target="_blank" rel="noopener noreferrer">
        <MessageCircleIcon /> Falar com o Balcão PDV
      </a>
    </Button>
  );
}
