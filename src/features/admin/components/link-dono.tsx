"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon, MessageCircleIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatData } from "@/lib/format";
import type { LinkDono } from "../actions";

/** Link de acesso do dono, com "Enviar pelo WhatsApp" e "Copiar". Aparece uma vez só. */
export function PainelLinkDono({ link, dono }: { link: LinkDono; dono: string }) {
  const [copiado, setCopiado] = useState(false);
  async function copiar(texto: string, aviso: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      toast.success(aviso);
    } catch {
      toast.error("Não foi possível copiar. Selecione o link e copie manualmente.");
    }
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-pretty text-muted-foreground">
        Mande o link para {dono}. Ele vale até {formatData(link.expiraEm)} e funciona uma vez só. Por segurança, ele não aparece de novo: se perder, gere outro na
        página da loja.
      </p>
      <Input readOnly value={link.link} aria-label="Link de acesso do dono" className="num text-xs" onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button asChild className="flex-1">
          <a href={link.whatsapp} target="_blank" rel="noopener noreferrer">
            <MessageCircleIcon /> Enviar pelo WhatsApp
          </a>
        </Button>
        <Button variant="outline" className="flex-1" onClick={() => copiar(link.mensagem, "Mensagem copiada")}>
          {copiado ? <CheckIcon /> : <CopyIcon />} Copiar mensagem
        </Button>
      </div>
    </div>
  );
}
