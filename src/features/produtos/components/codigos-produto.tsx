"use client";

import { useState, useTransition } from "react";
import { PlusIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormAlert } from "@/components/shared/form";
import { AVISO_CODIGO_ERRADO, codigoSuspeito } from "@/lib/codigo-barras";
import { formatData } from "@/lib/format";
import { acrescentarCodigo, removerCodigo } from "../actions";
import type { CodigoProduto } from "../queries";

/**
 * Códigos de barras de um produto já cadastrado. Acrescentar e remover valem na
 * hora (não dependem do "Salvar"). Remover é só de gerente/dono e fica no histórico.
 */
export function CodigosProduto({ produtoId, iniciais, podeRemover }: { produtoId: string; iniciais: CodigoProduto[]; podeRemover: boolean }) {
  const [codigos, setCodigos] = useState(iniciais);
  const [novo, setNovo] = useState("");
  const [conferido, setConferido] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();

  const valor = novo.trim();
  const suspeito = valor !== "" && codigoSuspeito(valor);

  function acrescentar() {
    if (!valor) return;
    setErro(null);
    // Dígito verificador não bate: o primeiro toque só avisa; o segundo confirma.
    if (suspeito && conferido !== valor) {
      setConferido(valor);
      return;
    }
    startSalvar(async () => {
      const r = await acrescentarCodigo(produtoId, valor);
      if (!r.ok) return setErro(r.erro);
      setCodigos(r.dados);
      setNovo("");
      setConferido(null);
      toast.success(r.mensagem);
    });
  }

  function remover(c: CodigoProduto) {
    setErro(null);
    startSalvar(async () => {
      const r = await removerCodigo(produtoId, c.id);
      setRemovendo(null);
      if (!r.ok) return setErro(r.erro);
      setCodigos(r.dados);
      toast.success(r.mensagem);
    });
  }

  return (
    <fieldset className="flex flex-col gap-2.5 rounded-xl border p-3" aria-busy={salvando}>
      <legend className="px-1 text-sm font-medium">Códigos de barras</legend>
      <FormAlert>{erro}</FormAlert>

      {codigos.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Códigos do produto">
          {codigos.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              {removendo === c.id ? (
                <>
                  <span className="text-pretty">
                    Remover o código <span className="num font-medium">{c.codigo}</span>? Ele deixa de funcionar no caixa.
                  </span>
                  <span className="flex shrink-0 gap-1.5">
                    <Button type="button" size="sm" variant="outline" onClick={() => setRemovendo(null)} disabled={salvando}>
                      Cancelar
                    </Button>
                    <Button type="button" size="sm" variant="destructive" onClick={() => remover(c)} disabled={salvando}>
                      Remover
                    </Button>
                  </span>
                </>
              ) : (
                <>
                  <span className="flex min-w-0 flex-col">
                    <span className="num font-medium">{c.codigo}</span>
                    <span className="text-xs text-muted-foreground">
                      acrescentado{c.criadoPor ? ` por ${c.criadoPor}` : ""} em {formatData(c.criadoEm)}
                    </span>
                  </span>
                  {podeRemover && (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => setRemovendo(c.id)}
                      disabled={salvando}
                      aria-label={`Remover o código ${c.codigo}`}
                      className="text-muted-foreground"
                    >
                      <XIcon />
                    </Button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">Nenhum código ainda. Leia com o leitor ou digite abaixo.</p>
      )}

      <div className="flex gap-2">
        <Input
          value={novo}
          onChange={(e) => {
            setNovo(e.target.value.replace(/\s/g, ""));
            setConferido(null);
          }}
          onKeyDown={(e) => {
            // o leitor manda Enter: acrescenta sem enviar o formulário do produto
            if (e.key === "Enter") {
              e.preventDefault();
              acrescentar();
            }
          }}
          placeholder="Acrescentar código"
          aria-label="Acrescentar código de barras"
          inputMode="numeric"
          autoComplete="off"
          maxLength={40}
          aria-describedby={suspeito ? "codigo-aviso" : undefined}
        />
        <Button type="button" variant="outline" onClick={acrescentar} disabled={!valor || salvando}>
          <PlusIcon /> {suspeito && conferido === valor ? "Acrescentar mesmo assim" : "Acrescentar"}
        </Button>
      </div>
      {suspeito && (
        <p id="codigo-aviso" role="alert" className="flex items-start gap-1.5 text-xs text-warning">
          <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />
          <span>
            {AVISO_CODIGO_ERRADO}
            {conferido === valor && " Se estiver certo, toque de novo em acrescentar."}
          </span>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Um produto pode ter vários códigos (fornecedores diferentes, embalagem nova). Acrescentar nunca apaga os que já existem.
      </p>
    </fieldset>
  );
}
