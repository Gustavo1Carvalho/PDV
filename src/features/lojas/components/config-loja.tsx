"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { ariaCampo, Field, FormAlert, SubmitButton, useErrosDeCampo } from "@/components/shared/form";
import { formatarCNPJ, formatarTelefone } from "@/lib/br";
import { ESTADO_INICIAL } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { salvarConfigLoja } from "../actions";

type Config = { nome: string; cnpj: string | null; telefone: string | null; descontoMax: number; vendaSemEstoque: "avisar" | "bloquear"; chavePix: string | null };

const OPCOES_ESTOQUE = [
  { v: "avisar", titulo: "Avisar e vender", texto: "O estoque pode ficar negativo; a tela avisa. Bom quando a contagem ainda não está em dia." },
  { v: "bloquear", titulo: "Não vender", texto: "Produto com estoque contado zerado não sai. Vale também para o combustível do tanque." },
] as const;

/**
 * Dados da loja e regras de venda. Só o dono edita; os outros veem.
 * Ids com prefixo "loja-": a mesma tela tem outros formulários com campo "nome".
 */
export function ConfigLoja({ inicial, podeEditar }: { inicial: Config; podeEditar: boolean }) {
  const [estado, acao] = useActionState(salvarConfigLoja, ESTADO_INICIAL);
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);
  const [cnpj, setCnpj] = useState(inicial.cnpj ? formatarCNPJ(inicial.cnpj) : "");
  const [telefone, setTelefone] = useState(inicial.telefone ? formatarTelefone(inicial.telefone) : "");
  const [estoque, setEstoque] = useState(inicial.vendaSemEstoque);
  const tratado = useRef<typeof estado | null>(null);

  useEffect(() => {
    if (estado.ok && tratado.current !== estado) {
      tratado.current = estado;
      toast.success(estado.mensagem);
    }
  }, [estado]);

  return (
    <form action={acao} onChange={onChange} className="flex flex-col gap-5" noValidate>
      <FormAlert>{estado.erro}</FormAlert>
      <fieldset disabled={!podeEditar} className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="loja-nome" label="Nome da loja" erro={c.nome} className="sm:col-span-2">
            <Input {...ariaCampo("loja-nome", c.nome)} name="nome" defaultValue={estado.valores?.nome ?? inicial.nome} maxLength={80} />
          </Field>
          <Field id="loja-cnpj" label="CNPJ" opcional erro={c.cnpj}>
            <Input {...ariaCampo("loja-cnpj", c.cnpj)} name="cnpj" value={cnpj} onChange={(e) => setCnpj(formatarCNPJ(e.target.value))} maxLength={18} />
          </Field>
          <Field id="loja-telefone" label="Telefone" opcional erro={c.telefone} dica="Sai no cupom.">
            <Input {...ariaCampo("loja-telefone", c.telefone, "Sai no cupom.")} name="telefone" value={telefone} onChange={(e) => setTelefone(formatarTelefone(e.target.value))} inputMode="tel" />
          </Field>
          <Field
            id="loja-chavePix"
            label="Chave Pix"
            opcional
            erro={c.chavePix}
            dica="CPF/CNPJ, e-mail, celular ou chave aleatória. Entra na mensagem de cobrança do fiado pelo WhatsApp."
            className="sm:col-span-2"
          >
            <Input
              {...ariaCampo("loja-chavePix", c.chavePix, "CPF/CNPJ, e-mail, celular ou chave aleatória. Entra na mensagem de cobrança do fiado pelo WhatsApp.")}
              name="chavePix"
              defaultValue={estado.valores?.chavePix ?? inicial.chavePix ?? ""}
              maxLength={140}
              autoComplete="off"
            />
          </Field>
        </div>

        <Field
          id="loja-descontoMax"
          label="Desconto máximo do operador"
          erro={c.descontoMax}
          dica="Em % do total da venda. Acima disso, só gerente ou dono. Com 0%, o operador não dá desconto."
        >
          <div className="flex items-center gap-2">
            <Input
              {...ariaCampo("loja-descontoMax", c.descontoMax, "dica")} name="descontoMax"
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              step={1}
              defaultValue={estado.valores?.descontoMax ?? Math.round(inicial.descontoMax * 100)}
              className="num w-24"
            />
            <span className="text-sm text-muted-foreground">%</span>
          </div>
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium">Quando faltar estoque</legend>
          <input type="hidden" name="vendaSemEstoque" value={estoque} />
          <div role="radiogroup" aria-label="Quando faltar estoque" className="grid gap-2 sm:grid-cols-2">
            {OPCOES_ESTOQUE.map((o) => (
              <button
                key={o.v}
                type="button"
                role="radio"
                aria-checked={estoque === o.v}
                onClick={() => setEstoque(o.v)}
                className={cn(
                  "flex flex-col items-start gap-0.5 rounded-xl border p-3 text-left text-sm disabled:cursor-not-allowed disabled:opacity-60",
                  estoque === o.v && "border-brand bg-brand-soft text-brand-soft-foreground ring-1 ring-brand",
                )}
              >
                <span className="font-medium">{o.titulo}</span>
                <span className="text-xs text-muted-foreground">{o.texto}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Produto que nunca teve o estoque contado é vendido sempre, sem aviso.</p>
        </fieldset>
      </fieldset>

      {podeEditar ? (
        <SubmitButton className="w-fit">Salvar configurações</SubmitButton>
      ) : (
        <p className="text-sm text-muted-foreground">Só o dono altera estas configurações.</p>
      )}
    </form>
  );
}
