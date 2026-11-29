"use client";

import { useState } from "react";
import { BanIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { CurrencyInput } from "@/components/shared/currency-input";
import { Money } from "@/components/shared/money";
import { formatBRL, margem } from "@/lib/money";
import { formatPercent } from "@/lib/format";

export function FormDemo() {
  const [preco, setPreco] = useState(1849);
  const [custo, setCusto] = useState(1290);
  const m = margem(preco, custo);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <Label htmlFor="d-nome">Nome do produto</Label>
        <Input id="d-nome" defaultValue="Café torrado e moído 500 g" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="d-preco">Preço de venda</Label>
        <CurrencyInput id="d-preco" value={preco} onChange={setPreco} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="d-custo">Custo</Label>
        <CurrencyInput id="d-custo" value={custo} onChange={setCusto} />
      </div>
      <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm sm:col-span-2">
        <span className="text-muted-foreground">Margem calculada</span>
        <span className={m !== null && m < 0 ? "num font-medium text-negative" : "num font-medium"}>
          {m === null ? "—" : formatPercent(m)} · lucro <Money value={preco - custo} />
        </span>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label>Unidade</Label>
        <Select defaultValue="UN">
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="UN">Unidade (UN)</SelectItem>
            <SelectItem value="KG">Quilo (KG)</SelectItem>
            <SelectItem value="L">Litro (L)</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="d-busca">Busca</Label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="d-busca" placeholder="Nome ou código" className="pl-9" />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="d-erro">Com erro</Label>
        <Input id="d-erro" aria-invalid defaultValue="789-ABC" />
        <span className="text-xs text-negative">Código de barras deve ter só números.</span>
      </div>
      <label htmlFor="d-switch" className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 sm:self-end">
        <span className="text-sm">Controlar estoque</span>
        <Switch id="d-switch" defaultChecked />
      </label>
    </div>
  );
}

export function ToastDemo() {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        onClick={() => toast.success("Venda nº 1.024 finalizada", { description: `${formatBRL(12740)} · Pix` })}
      >
        Sucesso
      </Button>
      <Button
        variant="outline"
        onClick={() => toast.error("Caixa fechado", { description: "Abra o caixa para começar a vender." })}
      >
        Erro
      </Button>
      <Button variant="outline" onClick={() => toast("Produto salvo", { description: "Preço atualizado para R$ 18,49." })}>
        Neutro
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.promise(new Promise((r) => setTimeout(r, 1200)), {
            loading: "Fechando caixa…",
            success: "Caixa fechado. Diferença de R$ 0,00.",
            error: "Não foi possível fechar o caixa.",
          })
        }
      >
        Carregando
      </Button>
    </div>
  );
}

export function CancelDialogDemo() {
  const [motivo, setMotivo] = useState("");
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="destructive">
          <BanIcon /> Cancelar venda
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancelar a venda nº 1.024?</DialogTitle>
          <DialogDescription>
            O estoque dos 3 itens volta para a loja. A venda continua no histórico, marcada como cancelada, com seu nome e o motivo.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="d-motivo">Motivo</Label>
          <Input id="d-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: cliente desistiu da compra" />
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Voltar</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button
              variant="destructive"
              disabled={motivo.trim().length < 3}
              onClick={() => toast("Venda nº 1.024 cancelada", { description: "Estoque devolvido." })}
            >
              Confirmar cancelamento
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SkeletonDemo() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-7 w-36" />
        <Skeleton className="h-3.5 w-20" />
      </div>
      <div className="flex flex-col gap-2.5 rounded-xl border bg-card p-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="size-8 rounded-md" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-3.5 w-14" />
          </div>
        ))}
      </div>
    </div>
  );
}
