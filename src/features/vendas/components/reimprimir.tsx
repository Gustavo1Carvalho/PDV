"use client";

import { useState } from "react";
import { CopyIcon, PrinterIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cupomTexto, type CupomDados } from "@/features/venda/cupom";
import { COLUNAS, imprimirCupom, useConfigImpressora } from "@/features/venda/impressora";

/** Reimpressão do cupom (2ª via), na largura da impressora deste computador. */
export function Reimprimir({ cupom }: { cupom: CupomDados }) {
  const [aberto, setAberto] = useState(false);
  const impressora = useConfigImpressora();
  const texto = cupomTexto(cupom, COLUNAS[impressora.largura]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Cupom copiado", { description: "Cole no WhatsApp ou onde quiser." });
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto do cupom e copie manualmente.");
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setAberto(true)}>
        <PrinterIcon /> Reimprimir cupom
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cupom da venda nº {cupom.numero}</DialogTitle>
            <DialogDescription>2ª via{cupom.cancelamento ? ", marcada como cancelada" : ""}.</DialogDescription>
          </DialogHeader>
          <pre
            className="cupom-papel max-h-96 overflow-auto rounded-lg border bg-card p-3 font-mono text-[11px] leading-snug whitespace-pre select-all"
            aria-label={`Cupom para bobina de ${impressora.largura} mm`}
          >
            {texto}
          </pre>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={copiar}>
              <CopyIcon /> Copiar
            </Button>
            <Button onClick={() => imprimirCupom(impressora.largura)}>
              <PrinterIcon /> Imprimir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
