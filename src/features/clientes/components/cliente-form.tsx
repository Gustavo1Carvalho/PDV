"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, PencilIcon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CurrencyInput } from "@/components/shared/currency-input";
import { Field, FormAlert } from "@/components/shared/form";
import { formatarDocumento, formatarTelefone } from "@/lib/br";
import { formatBRL } from "@/lib/money";
import { salvarCliente, type ErrosCliente } from "../actions";
import type { Cliente } from "../queries";

/** Botão "Novo cliente" (abre o cadastro e, ao salvar, vai para a conta dele). */
export function NovoCliente({ gerente }: { gerente: boolean }) {
  const [aberto, setAberto] = useState(false);
  const router = useRouter();
  return (
    <>
      <Button onClick={() => setAberto(true)}>
        <UserPlusIcon /> Novo cliente
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-lg">
          {aberto && (
            <Formulario
              gerente={gerente}
              onSalvo={(id) => {
                setAberto(false);
                router.push(`/clientes/${id}`);
              }}
              onClose={() => setAberto(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EditarCliente({ cliente, gerente }: { cliente: Cliente; gerente: boolean }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setAberto(true)}>
        <PencilIcon /> Editar
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-lg">
          {aberto && <Formulario cliente={cliente} gerente={gerente} onSalvo={() => setAberto(false)} onClose={() => setAberto(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Formulario({ cliente, gerente, onSalvo, onClose }: { cliente?: Cliente; gerente: boolean; onSalvo: (id: string) => void; onClose: () => void }) {
  const [nome, setNome] = useState(cliente?.nome ?? "");
  const [documento, setDocumento] = useState(cliente?.documento ? formatarDocumento(cliente.documento) : "");
  const [telefone, setTelefone] = useState(cliente?.telefone ? formatarTelefone(cliente.telefone) : "");
  const [endereco, setEndereco] = useState(cliente?.endereco ?? "");
  const [observacoes, setObservacoes] = useState(cliente?.observacoes ?? "");
  const [comLimite, setComLimite] = useState(cliente?.limite != null);
  const [limite, setLimite] = useState(cliente?.limite ?? 0);
  const [ativo, setAtivo] = useState(cliente?.ativo ?? true);
  const [campos, setCampos] = useState<ErrosCliente>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCampos({});
    startSalvar(async () => {
      const r = await salvarCliente({
        id: cliente?.id,
        nome,
        documento,
        telefone,
        endereco,
        observacoes,
        ...(gerente ? { limite: comLimite ? limite : null, ...(cliente ? { ativo } : {}) } : {}),
      });
      if (!r.ok) {
        setCampos(r.campos ?? {});
        setErro(r.erro ?? null);
        return;
      }
      toast.success(cliente ? "Cliente atualizado" : "Cliente cadastrado");
      onSalvo(r.id);
    });
  }

  const limpar = (campo: keyof ErrosCliente) => campos[campo] && setCampos({ ...campos, [campo]: undefined });

  return (
    <form onSubmit={salvar} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{cliente ? "Editar cliente" : "Novo cliente"}</DialogTitle>
        <DialogDescription>CPF ou CNPJ é opcional, mas ajuda a achar o cliente e a cobrar.</DialogDescription>
      </DialogHeader>
      <FormAlert>{erro}</FormAlert>

      <Field id="cli-nome" label="Nome" erro={campos.nome}>
        <Input
          id="cli-nome"
          value={nome}
          onChange={(e) => (setNome(e.target.value), limpar("nome"))}
          maxLength={120}
          autoComplete="off"
          autoFocus
          aria-invalid={!!campos.nome || undefined}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="cli-documento" label="CPF ou CNPJ" opcional erro={campos.documento}>
          <Input
            id="cli-documento"
            value={documento}
            onChange={(e) => (setDocumento(formatarDocumento(e.target.value)), limpar("documento"))}
            inputMode="text"
            autoComplete="off"
            maxLength={18}
            aria-invalid={!!campos.documento || undefined}
          />
        </Field>
        <Field id="cli-telefone" label="Telefone" opcional erro={campos.telefone}>
          <Input
            id="cli-telefone"
            value={telefone}
            onChange={(e) => (setTelefone(formatarTelefone(e.target.value)), limpar("telefone"))}
            inputMode="tel"
            autoComplete="off"
            placeholder="(11) 91234-5678"
            aria-invalid={!!campos.telefone || undefined}
          />
        </Field>
      </div>
      <Field id="cli-endereco" label="Endereço" opcional erro={campos.endereco} dica="Usado nas entregas.">
        <Input id="cli-endereco" value={endereco} onChange={(e) => (setEndereco(e.target.value), limpar("endereco"))} maxLength={300} autoComplete="off" />
      </Field>
      <Field id="cli-obs" label="Observações" opcional erro={campos.observacoes}>
        <Input id="cli-obs" value={observacoes} onChange={(e) => (setObservacoes(e.target.value), limpar("observacoes"))} maxLength={500} autoComplete="off" />
      </Field>

      <fieldset className="flex flex-col gap-3 rounded-xl border p-3">
        <legend className="px-1 text-sm font-medium">Limite para compras a prazo</legend>
        {gerente ? (
          <>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Definir um limite</span>
              <Switch checked={comLimite} onCheckedChange={setComLimite} aria-label="Definir um limite" />
            </label>
            {comLimite ? (
              <Field id="cli-limite" label="Limite (quanto pode ficar devendo)" dica="Com R$ 0,00 o cliente não compra a prazo. Operador não passa do limite; gerente e dono passam com aviso.">
                <CurrencyInput id="cli-limite" value={limite} onChange={setLimite} />
              </Field>
            ) : (
              <p className="text-xs text-muted-foreground">Sem limite: pode comprar a prazo à vontade.</p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {cliente?.limite != null ? `Limite de ${formatBRL(cliente.limite)}.` : "Sem limite."} Só gerente ou dono altera.
          </p>
        )}
      </fieldset>

      {gerente && cliente && (
        <label className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm">
          <span className="flex flex-col">
            <span className="font-medium">Cliente ativo</span>
            <span className="text-xs text-muted-foreground">Inativo não aparece na venda. Só dá para desativar quem não deve nada.</span>
          </span>
          <Switch checked={ativo} onCheckedChange={setAtivo} aria-label="Cliente ativo" />
        </label>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Voltar
        </Button>
        <Button type="submit" disabled={salvando}>
          {salvando && <Loader2Icon className="animate-spin" />}
          {cliente ? "Salvar" : "Cadastrar"}
        </Button>
      </DialogFooter>
    </form>
  );
}
