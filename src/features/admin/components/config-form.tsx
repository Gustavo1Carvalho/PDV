"use client";

import { useState, useTransition } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ariaCampo, Field, FormAlert } from "@/components/shared/form";
import { formatarTelefone } from "@/lib/br";
import { salvarConfig } from "../actions";
import type { Config } from "../queries";

const ROTULOS: Record<string, string> = {
  carenciaDias: "Dias até bloquear",
  avisoDias: "Avisar antes",
  antecedenciaDias: "Gerar a cobrança",
  multa: "Multa",
  juros: "Juros ao mês",
  whatsapp: "WhatsApp comercial",
};

/** 2 → "2"; 2.5 → "2,5" */
const percentual = (n: number) => String(n).replace(".", ",");

export function ConfigForm({ config, multaJuros }: { config: Config; multaJuros: { multa: number; juros: number } }) {
  const [carenciaDias, setCarencia] = useState(String(config.carencia_dias));
  const [avisoDias, setAviso] = useState(String(config.aviso_dias));
  const [antecedenciaDias, setAntecedencia] = useState(String(config.antecedencia_dias));
  const [multa, setMulta] = useState(percentual(multaJuros.multa));
  const [juros, setJuros] = useState(percentual(multaJuros.juros));
  const [whatsapp, setWhatsapp] = useState(config.whatsapp_comercial ? formatarTelefone(config.whatsapp_comercial.slice(2)) : "");
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();
  const numero = (v: string) => v.replace(/\D/g, "").slice(0, 2);
  const decimal = (v: string) => v.replace(/[^\d,.]/g, "").slice(0, 5);

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCampos({});
    startSalvar(async () => {
      const r = await salvarConfig({ carenciaDias, avisoDias, antecedenciaDias, multa, juros, whatsapp });
      if (!r.ok) {
        const errados = Object.keys(r.campos ?? {}).map((c) => `“${ROTULOS[c] ?? c}”`);
        setCampos(r.campos ?? {});
        setErro(r.erro ?? (errados.length ? `Nada foi salvo. Confira ${errados.length > 1 ? "os campos" : "o campo"} ${errados.join(" e ")}.` : "Nada foi salvo. Tente de novo."));
        return;
      }
      toast.success("Configurações salvas.");
    });
  }

  return (
    <form onSubmit={enviar} className="flex max-w-2xl flex-col gap-6" noValidate>
      <FormAlert>{erro}</FormAlert>
      <fieldset className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
        <legend className="sr-only">Cobrança</legend>
        <h2 className="text-sm font-medium" aria-hidden>
          Cobrança
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="carenciaDias" label="Dias até bloquear" erro={campos.carenciaDias} dica="Depois do vencimento.">
            <Input {...ariaCampo("carenciaDias", campos.carenciaDias, "Depois do vencimento.")} value={carenciaDias} onChange={(e) => setCarencia(numero(e.target.value))} inputMode="numeric" />
          </Field>
          <Field id="avisoDias" label="Avisar antes" erro={campos.avisoDias} dica="Dias antes do vencimento.">
            <Input {...ariaCampo("avisoDias", campos.avisoDias, "Dias antes do vencimento.")} value={avisoDias} onChange={(e) => setAviso(numero(e.target.value))} inputMode="numeric" />
          </Field>
          <Field id="antecedenciaDias" label="Gerar a cobrança" erro={campos.antecedenciaDias} dica="Dias antes do vencimento.">
            <Input
              {...ariaCampo("antecedenciaDias", campos.antecedenciaDias, "Dias antes do vencimento.")}
              value={antecedenciaDias}
              onChange={(e) => setAntecedencia(numero(e.target.value))}
              inputMode="numeric"
            />
          </Field>
        </div>
        <p className="text-xs text-pretty text-muted-foreground">
          Vencida, a loja continua funcionando com a faixa “O sistema será bloqueado em X dias”. Passados os dias até bloquear, só “Minha assinatura” continua aberta
          para o dono pagar. Lojas de demonstração ficam sempre liberadas.
        </p>
      </fieldset>
      <fieldset className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
        <legend className="sr-only">Multa e juros por atraso</legend>
        <h2 className="text-sm font-medium" aria-hidden>
          Multa e juros por atraso
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="multa" label="Multa (%)" erro={campos.multa} dica="Uma vez, depois do vencimento.">
            <Input {...ariaCampo("multa", campos.multa, "Uma vez, depois do vencimento.")} value={multa} onChange={(e) => setMulta(decimal(e.target.value))} inputMode="decimal" />
          </Field>
          <Field id="juros" label="Juros ao mês (%)" erro={campos.juros} dica="Proporcional aos dias de atraso.">
            <Input {...ariaCampo("juros", campos.juros, "Proporcional aos dias de atraso.")} value={juros} onChange={(e) => setJuros(decimal(e.target.value))} inputMode="decimal" />
          </Field>
        </div>
        <p className="text-xs text-pretty text-muted-foreground">
          0 = sem multa e sem juros. O Asaas cobra no Pix, no boleto e no cartão pagos depois do vencimento. Vale para as cobranças criadas a partir de agora; mensalidade
          que já estava vencida quando o dono tocou em Pagar vence no dia e fica sem multa. Costuma-se usar até 2% de multa e 1% de juros ao mês.
        </p>
      </fieldset>
      <fieldset className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
        <legend className="sr-only">Contato</legend>
        <h2 className="text-sm font-medium" aria-hidden>
          Contato
        </h2>
        <Field id="whatsapp" label="WhatsApp comercial" opcional erro={campos.whatsapp} dica="Aparece em “Falar com o Balcão PDV”, na tela de bloqueio e na de quem não tem loja.">
          <Input
            {...ariaCampo("whatsapp", campos.whatsapp, "Aparece em “Falar com o Balcão PDV”, na tela de bloqueio e na de quem não tem loja.")}
            value={whatsapp}
            onChange={(e) => setWhatsapp(formatarTelefone(e.target.value))}
            inputMode="tel"
            className="max-w-60"
          />
        </Field>
      </fieldset>
      <Button type="submit" className="w-fit" disabled={salvando}>
        {salvando && <Loader2Icon className="animate-spin" />}
        Salvar
      </Button>
    </form>
  );
}
