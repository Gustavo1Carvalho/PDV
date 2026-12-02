"use client";

import { useState, useTransition } from "react";
import { CheckIcon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FormAlert } from "@/components/shared/form";
import { excluirCategoria, salvarCategoria } from "../actions";
import type { CategoriaGestao } from "../queries";

export function CategoriasDialog({ aberto, categorias, onClose }: { aberto: boolean; categorias: CategoriaGestao[]; onClose: () => void }) {
  const [nova, setNova] = useState("");
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);
  const [excluindo, setExcluindo] = useState<CategoriaGestao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();

  function rodar(acao: () => Promise<{ ok: boolean; erro?: string; mensagem?: string }>, depois?: () => void) {
    setErro(null);
    startSalvar(async () => {
      const r = await acao();
      if (!r.ok) return setErro(r.erro ?? "Não foi possível salvar.");
      toast.success(r.mensagem);
      depois?.();
    });
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Categorias</DialogTitle>
          <DialogDescription>Organizam a tela de venda. Excluir uma categoria não apaga os produtos.</DialogDescription>
        </DialogHeader>
        <FormAlert>{erro}</FormAlert>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            rodar(() => salvarCategoria(null, nova), () => setNova(""));
          }}
        >
          <Input value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Nova categoria" maxLength={40} aria-label="Nome da nova categoria" />
          <Button type="submit" disabled={salvando || !nova.trim()}>
            <PlusIcon /> Criar
          </Button>
        </form>

        <ul className="flex flex-col divide-y rounded-lg border">
          {categorias.map((c) => (
            <li key={c.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              {editando?.id === c.id ? (
                <form
                  className="flex flex-1 items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    rodar(() => salvarCategoria(c.id, editando.nome), () => setEditando(null));
                  }}
                >
                  <Input value={editando.nome} onChange={(e) => setEditando({ id: c.id, nome: e.target.value })} autoFocus maxLength={40} aria-label="Novo nome" className="h-8" />
                  <Button type="submit" size="icon-sm" variant="ghost" aria-label="Salvar nome" disabled={salvando}><CheckIcon /></Button>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label="Cancelar" onClick={() => setEditando(null)}><XIcon /></Button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate font-medium">{c.nome}</span>
                  <span className="num text-xs text-muted-foreground">{c.produtos} {c.produtos === 1 ? "produto" : "produtos"}</span>
                  <Button size="icon-sm" variant="ghost" aria-label={`Renomear ${c.nome}`} onClick={() => setEditando({ id: c.id, nome: c.nome })}><PencilIcon /></Button>
                  <Button size="icon-sm" variant="ghost" aria-label={`Excluir ${c.nome}`} className="text-muted-foreground hover:text-negative" onClick={() => setExcluindo(c)}>
                    <Trash2Icon />
                  </Button>
                </>
              )}
            </li>
          ))}
          {!categorias.length && <li className="px-3 py-4 text-sm text-muted-foreground">Nenhuma categoria ainda.</li>}
        </ul>

        {excluindo && (
          <div className="flex flex-col gap-3 rounded-lg border border-negative/30 bg-negative-soft p-3 text-sm">
            <p>
              Excluir <strong>{excluindo.nome}</strong>?{" "}
              {excluindo.produtos > 0 && `Os ${excluindo.produtos} produtos dela ficam “Sem categoria”.`}
            </p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setExcluindo(null)}>Voltar</Button>
              <Button size="sm" variant="destructive" disabled={salvando} onClick={() => rodar(() => excluirCategoria(excluindo.id), () => setExcluindo(null))}>
                Excluir categoria
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
