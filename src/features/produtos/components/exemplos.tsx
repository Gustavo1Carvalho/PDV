"use client";

import { useState, useTransition } from "react";
import { Loader2Icon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormAlert } from "@/components/shared/form";
import { apagarProdutosExemplo } from "../actions";

const produtos = (n: number) => `${n} ${n === 1 ? "produto" : "produtos"}`;

/** Aviso dos produtos de exemplo, com "Apagar produtos de exemplo" (dono e gerente). */
export function AvisoExemplos({
  quantidade,
  podeApagar,
}: {
  quantidade: number;
  podeApagar: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [apagando, startApagar] = useTransition();

  function apagar() {
    setErro(null);
    startApagar(async () => {
      const r = await apagarProdutosExemplo();
      if (!r.ok) return setErro(r.erro);
      setAberto(false);
      const { apagados, mantidos } = r.dados;
      toast.success(
        `${produtos(apagados)} de exemplo ${apagados === 1 ? "apagado" : "apagados"}.` +
          (mantidos
            ? ` ${produtos(mantidos)} já ${mantidos === 1 ? "vendido ficou" : "vendidos ficaram"} na lista, sem a etiqueta.`
            : ""),
      );
    });
  }

  return (
    <section
      className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-5 py-4 shadow-card"
      aria-label="Produtos de exemplo"
    >
      <p className="min-w-60 flex-1 text-sm text-pretty">
        <span className="font-medium">
          {quantidade === 1
            ? "1 produto de exemplo"
            : `${quantidade} produtos de exemplo`}
        </span>{" "}
        <span className="text-muted-foreground">
          (etiqueta “exemplo”).{" "}
          {podeApagar
            ? "Quando tiver a sua lista, apague de uma vez os que não usa."
            : "O dono ou o gerente pode apagá-los."}
        </span>
      </p>
      {podeApagar && (
        <Button variant="outline" onClick={() => setAberto(true)}>
          <Trash2Icon /> Apagar produtos de exemplo
        </Button>
      )}
      <Dialog open={aberto} onOpenChange={(o) => !apagando && setAberto(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Apagar os produtos de exemplo?</DialogTitle>
            <DialogDescription>
              Saem da loja os produtos com a etiqueta “exemplo” que nunca foram
              vendidos. Os que já tiveram venda ficam na lista e só perdem a
              etiqueta. Não dá para desfazer.
            </DialogDescription>
          </DialogHeader>
          <FormAlert>{erro}</FormAlert>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setAberto(false)}
              disabled={apagando}
            >
              Voltar
            </Button>
            <Button variant="destructive" onClick={apagar} disabled={apagando}>
              {apagando && <Loader2Icon className="animate-spin" />}
              Apagar {produtos(quantidade)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
