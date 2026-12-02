"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FormAlert } from "@/components/shared/form";
import { lerEtiqueta, montarEtiqueta, type ConfigBalanca } from "@/lib/balanca";
import { formatBRL } from "@/lib/money";
import { formatQuantidade } from "@/lib/quantity";
import { cn } from "@/lib/utils";
import { salvarBalanca } from "../actions";

/** Formato da etiqueta da balança (por loja) com exemplo e um campo para testar uma etiqueta real. */
export function BalancaConfig({ inicial, podeEditar }: { inicial: ConfigBalanca; podeEditar: boolean }) {
  const [cfg, setCfg] = useState(inicial);
  const [teste, setTeste] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();
  const cabe = cfg.digitosCodigo + cfg.digitosValor <= 11;
  const exemplo = cabe ? montarEtiqueta("1".padStart(cfg.digitosCodigo, "0"), cfg.tipo === "preco" ? 874 : 1250, cfg) : null;
  const lido = teste.trim() ? lerEtiqueta(teste.trim(), cfg) : null;
  const mudou = JSON.stringify(cfg) !== JSON.stringify(inicial);

  function salvar() {
    setErro(null);
    startSalvar(async () => {
      const r = await salvarBalanca(cfg);
      if (!r.ok) return setErro(r.erro);
      toast.success(r.mensagem);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <FormAlert>{erro}</FormAlert>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field id="bal-prefixo" label="Começa com">
          <Input
            id="bal-prefixo"
            value={cfg.prefixo}
            disabled={!podeEditar}
            onChange={(e) => setCfg({ ...cfg, prefixo: e.target.value.replace(/\D/g, "").slice(-1) || cfg.prefixo })}
            inputMode="numeric"
            className="num"
          />
        </Field>
        <Field id="bal-codigo" label="Dígitos do código">
          <Select value={String(cfg.digitosCodigo)} disabled={!podeEditar} onValueChange={(v) => setCfg({ ...cfg, digitosCodigo: Number(v) })}>
            <SelectTrigger id="bal-codigo" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[4, 5, 6].map((n) => (
                <SelectItem key={n} value={String(n)}>{n} dígitos</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field id="bal-tipo" label="A etiqueta traz">
          <Select value={cfg.tipo} disabled={!podeEditar} onValueChange={(v) => setCfg({ ...cfg, tipo: v as ConfigBalanca["tipo"] })}>
            <SelectTrigger id="bal-tipo" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="preco">Preço total</SelectItem>
              <SelectItem value="peso">Peso (gramas)</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field id="bal-valor" label="Dígitos do valor">
          <Select value={String(cfg.digitosValor)} disabled={!podeEditar} onValueChange={(v) => setCfg({ ...cfg, digitosValor: Number(v) })}>
            <SelectTrigger id="bal-valor" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="5">5 dígitos</SelectItem>
              <SelectItem value="6">6 dígitos</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>

      {exemplo ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          Exemplo: <span className="num font-medium text-foreground">{exemplo}</span> = produto com código de balança{" "}
          <span className="num">{"1".padStart(cfg.digitosCodigo, "0")}</span>,{" "}
          {cfg.tipo === "preco" ? `preço total ${formatBRL(874)}` : `peso ${formatQuantidade(1250, "KG")}`}.
        </p>
      ) : (
        <p className="text-sm text-negative">Código e valor não cabem juntos numa etiqueta de 13 dígitos.</p>
      )}

      <Field id="bal-teste" label="Testar uma etiqueta" opcional dica="Leia uma etiqueta impressa pela sua balança aqui para conferir o formato.">
        <Input id="bal-teste" value={teste} onChange={(e) => setTeste(e.target.value.replace(/\s/g, ""))} inputMode="numeric" placeholder="Leia a etiqueta com o leitor" className="num" />
      </Field>
      {teste.trim() && (
        <p className={cn("text-sm", lido ? "text-positive" : "text-negative")} role="status">
          {lido
            ? `Lido: código do produto ${lido.codigoProduto} · ${cfg.tipo === "preco" ? `preço ${formatBRL(lido.valor)}` : `peso ${formatQuantidade(lido.valor, "KG")}`}`
            : "Não é uma etiqueta neste formato (confira o primeiro dígito e o tamanho), ou o último dígito não confere."}
        </p>
      )}

      {podeEditar ? (
        <Button className="self-start" onClick={salvar} disabled={salvando || !mudou || !cabe}>
          Salvar formato da etiqueta
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">Só o dono altera o formato.</p>
      )}
    </div>
  );
}
