"use client";

import { useState, useTransition } from "react";
import { CheckIcon, CopyIcon, Loader2Icon, MessageCircleIcon, UserPlusIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FormAlert } from "@/components/shared/form";
import { formatarTelefone } from "@/lib/br";
import { formatData } from "@/lib/format";
import { cn } from "@/lib/utils";
import { alterarMembro, cancelarConvite, criarConvite, type ConviteCriado } from "../actions";
import { NOME_PAPEL, RESUMO_PAPEL } from "../papeis";
import type { ConvitePendente, Membro } from "../queries";

/** Pessoas com acesso ao sistema e convites. Só o dono altera. */
export function Equipe({ membros, convites, dono }: { membros: Membro[]; convites: ConvitePendente[]; dono: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y rounded-xl border" aria-label="Equipe">
        {membros.map((m) => (
          <LinhaMembro key={m.userId} m={m} podeAlterar={dono && !m.eu && m.papel !== "dono"} />
        ))}
      </ul>

      {dono && convites.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Convites esperando resposta</h3>
          <ul className="flex flex-col divide-y rounded-xl border border-dashed" aria-label="Convites pendentes">
            {convites.map((c) => (
              <LinhaConvite key={c.id} c={c} />
            ))}
          </ul>
        </div>
      )}

      {dono && <Convidar />}
    </div>
  );
}

function LinhaMembro({ m, podeAlterar }: { m: Membro; podeAlterar: boolean }) {
  const [salvando, startSalvar] = useTransition();

  function alterar(papel: "operador" | "gerente", ativo: boolean) {
    startSalvar(async () => {
      const r = await alterarMembro({ userId: m.userId, papel, ativo });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(ativo === m.ativo ? `${m.nome} agora é ${NOME_PAPEL[papel].toLowerCase()}.` : ativo ? `${m.nome} voltou a ter acesso.` : `${m.nome} não tem mais acesso à loja.`, {
        description: !ativo && m.caixaAberto ? `O caixa nº ${m.caixaAberto} continua aberto: um gerente ou o dono pode fechá-lo.` : undefined,
      });
    });
  }

  return (
    <li className={cn("flex flex-wrap items-center justify-between gap-3 px-4 py-3", !m.ativo && "text-muted-foreground")}>
      <span className="flex min-w-0 flex-col">
        <span className="flex flex-wrap items-center gap-2">
          <span className={cn("font-medium", !m.ativo && "line-through")}>{m.nome}</span>
          {m.eu && <span className="text-xs text-muted-foreground">(você)</span>}
          {!m.ativo && <Badge variant="outline">Sem acesso</Badge>}
          {m.caixaAberto && m.ativo && <Badge variant="secondary">caixa nº {m.caixaAberto} aberto</Badge>}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {m.email} · desde {formatData(m.desde)}
        </span>
      </span>
      <span className="flex items-center gap-2">
        {podeAlterar && m.ativo ? (
          <Select value={m.papel} onValueChange={(v) => alterar(v as "operador" | "gerente", true)} disabled={salvando}>
            <SelectTrigger className="w-32 pointer-coarse:h-11" aria-label={`Papel de ${m.nome}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="operador">Operador</SelectItem>
              <SelectItem value="gerente">Gerente</SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <Badge variant="secondary">{NOME_PAPEL[m.papel]}</Badge>
        )}
        {podeAlterar && (
          <Button
            variant="ghost"
            size="sm"
            disabled={salvando}
            onClick={() => alterar(m.papel as "operador" | "gerente", !m.ativo)}
            aria-label={`${m.ativo ? "Desativar acesso de" : "Reativar acesso de"} ${m.nome}`}
          >
            {salvando && <Loader2Icon className="animate-spin" />}
            {m.ativo ? "Desativar acesso" : "Reativar"}
          </Button>
        )}
      </span>
    </li>
  );
}

function LinhaConvite({ c }: { c: ConvitePendente }) {
  const [salvando, startSalvar] = useTransition();
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
      <span className="flex min-w-0 flex-col">
        <span>
          {c.nome ?? "Sem nome"} · <span className="text-muted-foreground">{NOME_PAPEL[c.papel]}</span>
        </span>
        <span className="text-xs text-muted-foreground">
          {c.telefone && `${formatarTelefone(c.telefone)} · `}vale até {formatData(c.expiraEm)}
        </span>
      </span>
      <Button
        variant="ghost"
        size="sm"
        disabled={salvando}
        aria-label={`Cancelar convite de ${c.nome ?? "sem nome"}`}
        onClick={() =>
          startSalvar(async () => {
            const r = await cancelarConvite(c.id);
            if (!r.ok) toast.error(r.erro);
            else toast.success("Convite cancelado. O link não funciona mais.");
          })
        }
      >
        <XIcon /> Cancelar
      </Button>
    </li>
  );
}

function Convidar() {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button variant="outline" className="w-fit" onClick={() => setAberto(true)}>
        <UserPlusIcon /> Convidar pessoa
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-md">{aberto && <FormularioConvite onClose={() => setAberto(false)} />}</DialogContent>
      </Dialog>
    </>
  );
}

function FormularioConvite({ onClose }: { onClose: () => void }) {
  const [papel, setPapel] = useState<"operador" | "gerente">("operador");
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [convite, setConvite] = useState<ConviteCriado | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [salvando, startSalvar] = useTransition();

  function criar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCampos({});
    startSalvar(async () => {
      const r = await criarConvite({ papel, nome, telefone });
      if (!r.ok) {
        setCampos(r.campos ?? {});
        setErro(r.erro ?? null);
        return;
      }
      setConvite(r.convite);
    });
  }

  async function copiar(texto: string, aviso: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      toast.success(aviso);
    } catch {
      toast.error("Não foi possível copiar. Selecione o link e copie manualmente.");
    }
  }

  if (convite) {
    return (
      <div className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Convite pronto</DialogTitle>
          <DialogDescription>
            Mande o link para {nome.trim() || "a pessoa"}. Ele vale até {formatData(convite.expiraEm)} e funciona uma vez só. Por segurança, ele não aparece de novo
            depois que você fechar esta janela: se perder, cancele e crie outro.
          </DialogDescription>
        </DialogHeader>
        <Input readOnly value={convite.link} aria-label="Link do convite" className="num text-xs" onFocus={(e) => e.currentTarget.select()} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild className="flex-1">
            <a href={convite.whatsapp} target="_blank" rel="noopener noreferrer">
              <MessageCircleIcon /> Enviar pelo WhatsApp
            </a>
          </Button>
          <Button variant="outline" className="flex-1" onClick={() => copiar(convite.mensagem, "Mensagem copiada")}>
            {copiado ? <CheckIcon /> : <CopyIcon />} Copiar mensagem
          </Button>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Concluir
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form onSubmit={criar} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>Convidar para a equipe</DialogTitle>
        <DialogDescription>A pessoa recebe um link, cria a própria senha e já entra na loja com o papel escolhido.</DialogDescription>
      </DialogHeader>
      <FormAlert>{erro}</FormAlert>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Papel</legend>
        <div role="radiogroup" aria-label="Papel" className="grid gap-2 sm:grid-cols-2">
          {(["operador", "gerente"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={papel === p}
              onClick={() => setPapel(p)}
              className={cn(
                "flex flex-col items-start gap-0.5 rounded-xl border p-3 text-left text-sm",
                papel === p && "border-brand bg-brand-soft text-brand-soft-foreground ring-1 ring-brand",
              )}
            >
              <span className="font-medium">{NOME_PAPEL[p]}</span>
              <span className="text-xs text-muted-foreground">{RESUMO_PAPEL[p]}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <Field id="conv-nome" label="Nome da pessoa" opcional erro={campos.nome}>
        <Input id="conv-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} autoComplete="off" />
      </Field>
      <Field id="conv-tel" label="WhatsApp da pessoa" opcional erro={campos.telefone} dica="Com o número, o WhatsApp já abre na conversa dela.">
        <Input
          id="conv-tel"
          value={telefone}
          onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
          inputMode="tel"
          placeholder="(11) 91234-5678"
          autoComplete="off"
        />
      </Field>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Voltar
        </Button>
        <Button type="submit" disabled={salvando}>
          {salvando && <Loader2Icon className="animate-spin" />}
          Criar link do convite
        </Button>
      </DialogFooter>
    </form>
  );
}
