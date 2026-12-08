"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyInput } from "@/components/shared/currency-input";
import { ariaCampo, Field, FormAlert } from "@/components/shared/form";
import { formatarDocumento, formatarTelefone } from "@/lib/br";
import { formatBRL } from "@/lib/money";
import { SEGMENTO_INFO, SEGMENTOS, type Segmento } from "@/lib/segmentos";
import { cadastrarLoja, type LinkDono } from "../actions";
import type { Plano } from "../queries";
import { PainelLinkDono } from "./link-dono";

const vale = (p: Plano, s: Segmento) => p.ativo && (p.segmentos.length === 0 || p.segmentos.includes(s));

/** hoje: AAAA-MM-DD (São Paulo). A 1ª mensalidade vence no cadastro; o dia do vencimento começa igual a hoje. */
export function CadastroLoja({ planos, hoje }: { planos: Plano[]; hoje: string }) {
  const diaHoje = Number(hoje.slice(8, 10));
  const [segmento, setSegmento] = useState<Segmento | "">("");
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [telefone, setTelefone] = useState("");
  const [donoNome, setDonoNome] = useState("");
  const [donoEmail, setDonoEmail] = useState("");
  const [donoWhatsapp, setDonoWhatsapp] = useState("");
  const [donoDocumento, setDonoDocumento] = useState("");
  const [planoId, setPlanoId] = useState("");
  const [ciclo, setCiclo] = useState<"mensal" | "anual">("mensal");
  const [valor, setValor] = useState(0);
  const [desconto, setDesconto] = useState(0);
  const [descontoMeses, setDescontoMeses] = useState("");
  const [diaVencimento, setDiaVencimento] = useState(diaHoje <= 28 ? String(diaHoje) : "");
  const [cortesiaAte, setCortesiaAte] = useState("");
  const [observacao, setObservacao] = useState("");
  // Decisão: loja nova nasce sem produtos; exemplos só em casos especiais.
  const [exemplos, setExemplos] = useState(false);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [pronto, setPronto] = useState<{ lojaId: string; link: LinkDono } | null>(null);
  const [salvando, startSalvar] = useTransition();

  const disponiveis = segmento ? planos.filter((p) => vale(p, segmento)) : [];
  const plano = disponiveis.find((p) => p.id === planoId);
  const valorPlano = plano ? (ciclo === "anual" ? (plano.valor_anual ?? 0) : plano.valor_mensal) : 0;
  const personalizado = plano != null && valor > 0 && valor !== valorPlano;
  const pedeObservacao = personalizado || desconto > 0;

  function escolherPlano(id: string, c = ciclo) {
    setPlanoId(id);
    const p = planos.find((x) => x.id === id);
    const ok = c === "anual" && p?.valor_anual ? "anual" : "mensal";
    setCiclo(ok);
    setValor(p ? (ok === "anual" ? (p.valor_anual ?? 0) : p.valor_mensal) : 0);
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCampos({});
    startSalvar(async () => {
      const r = await cadastrarLoja({
        nome,
        segmento: segmento as Segmento,
        cnpj,
        telefone,
        donoNome,
        donoEmail,
        donoWhatsapp,
        donoDocumento,
        planoId,
        ciclo,
        valor: personalizado ? valor : undefined,
        desconto,
        descontoMeses,
        diaVencimento,
        cortesiaAte,
        observacao,
        exemplos,
      });
      if (!r.ok) {
        setCampos(r.campos ?? {});
        setErro(r.erro ?? (r.campos ? "Confira os campos marcados." : null));
        return;
      }
      setPronto({ lojaId: r.lojaId, link: r.link });
    });
  }

  if (pronto) {
    return (
      <section className="flex max-w-xl flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card animate-fade-up" aria-label="Loja cadastrada">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{nome} cadastrada</h2>
          <p className="text-sm text-muted-foreground">
            {cortesiaAte ? "A loja já funciona (cortesia)." : "A loja fica travada até a primeira mensalidade ser paga."} Agora mande o link de acesso para o dono.
          </p>
        </div>
        <PainelLinkDono link={pronto.link} dono={donoNome.split(" ")[0]} />
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href={`/admin/lojas/${pronto.lojaId}`}>Abrir a loja no painel</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/admin">Voltar para as lojas</Link>
          </Button>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={enviar} className="flex max-w-3xl flex-col gap-6" noValidate>
      <FormAlert>{erro}</FormAlert>

      <Bloco titulo="Loja">
        <Field id="segmento" label="Tipo de loja" erro={campos.segmento}>
          <Select
            value={segmento}
            onValueChange={(v) => {
              setSegmento(v as Segmento);
              const p = planos.find((x) => x.id === planoId);
              if (!p || !vale(p, v as Segmento)) escolherPlano("");
            }}
          >
            <SelectTrigger id="segmento" aria-invalid={campos.segmento ? true : undefined} className="w-full">
              <SelectValue placeholder="Escolha" />
            </SelectTrigger>
            <SelectContent>
              {SEGMENTOS.map((s) => (
                <SelectItem key={s} value={s}>
                  {SEGMENTO_INFO[s].nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field id="nome" label="Nome da loja" erro={campos.nome}>
          <Input {...ariaCampo("nome", campos.nome)} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} />
        </Field>
        <Field id="cnpj" label="CNPJ da loja" opcional erro={campos.cnpj}>
          <Input {...ariaCampo("cnpj", campos.cnpj)} value={cnpj} onChange={(e) => setCnpj(e.target.value)} inputMode="text" />
        </Field>
        <Field id="telefone" label="Telefone da loja" opcional erro={campos.telefone}>
          <Input {...ariaCampo("telefone", campos.telefone)} value={telefone} onChange={(e) => setTelefone(formatarTelefone(e.target.value))} inputMode="tel" />
        </Field>
        <label className="flex items-start gap-2.5 text-sm sm:col-span-2">
          <input type="checkbox" className="mt-0.5 size-4 accent-brand" checked={exemplos} onChange={(e) => setExemplos(e.target.checked)} />
          <span>
            Começar com produtos de exemplo
            <span className="block text-xs text-pretty text-muted-foreground">
              {exemplos
                ? "A loja começa com o catálogo de exemplo do segmento, com a etiqueta “exemplo”. O dono apaga de uma vez em Produtos."
                : "Desmarcado, a loja nasce sem produtos e o dono importa a planilha dele."}
              {segmento === "posto" && " No posto, os combustíveis com tanques e bicos são criados sempre (o dono ajusta os preços)."}
            </span>
          </span>
        </label>
      </Bloco>

      <Bloco titulo="Dono">
        <Field id="donoNome" label="Nome do dono" erro={campos.donoNome}>
          <Input {...ariaCampo("donoNome", campos.donoNome)} value={donoNome} onChange={(e) => setDonoNome(e.target.value)} maxLength={80} autoComplete="off" />
        </Field>
        <Field id="donoEmail" label="E-mail do dono" erro={campos.donoEmail}>
          <Input {...ariaCampo("donoEmail", campos.donoEmail)} type="email" value={donoEmail} onChange={(e) => setDonoEmail(e.target.value)} autoComplete="off" />
        </Field>
        <Field id="donoWhatsapp" label="WhatsApp do dono" erro={campos.donoWhatsapp} dica="O link de acesso vai para este número.">
          <Input
            {...ariaCampo("donoWhatsapp", campos.donoWhatsapp, "O link de acesso vai para este número.")}
            value={donoWhatsapp}
            onChange={(e) => setDonoWhatsapp(formatarTelefone(e.target.value))}
            inputMode="tel"
          />
        </Field>
        <Field id="donoDocumento" label="CPF ou CNPJ do dono" erro={campos.donoDocumento}>
          <Input {...ariaCampo("donoDocumento", campos.donoDocumento)} value={donoDocumento} onChange={(e) => setDonoDocumento(formatarDocumento(e.target.value))} />
        </Field>
      </Bloco>

      <Bloco titulo="Cobrança">
        <Field id="planoId" label="Plano" erro={campos.planoId} dica={!segmento ? "Escolha primeiro o tipo de loja." : plano?.descricao ?? undefined}>
          <Select value={planoId} onValueChange={(v) => escolherPlano(v)} disabled={!segmento}>
            <SelectTrigger id="planoId" aria-invalid={campos.planoId ? true : undefined} className="w-full">
              <SelectValue placeholder={segmento ? "Escolha o plano" : "—"} />
            </SelectTrigger>
            <SelectContent>
              {disponiveis.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.nome} · {formatBRL(p.valor_mensal)}/mês
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field id="ciclo" label="Cobrança" dica={plano?.valor_anual ? `Anual: ${formatBRL(plano.valor_anual)}` : "Este plano só tem cobrança mensal."}>
          <Select value={ciclo} onValueChange={(v) => escolherPlano(planoId, v as "mensal" | "anual")} disabled={!plano?.valor_anual}>
            <SelectTrigger id="ciclo" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="mensal">Mensal</SelectItem>
              <SelectItem value="anual">Anual</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field
          id="valor"
          label={ciclo === "anual" ? "Valor por ano" : "Valor por mês"}
          erro={campos.valor}
          dica={personalizado ? `Valor só desta loja (o plano é ${formatBRL(valorPlano)}). Reajuste do plano não muda este valor.` : "Do plano. Mude para combinar um valor só com esta loja."}
        >
          <CurrencyInput id="valor" value={valor} onChange={setValor} disabled={!plano} aria-describedby="valor-dica" />
        </Field>
        <Field
          id="diaVencimento"
          label="Dia do vencimento"
          erro={campos.diaVencimento}
          dica={
            cortesiaAte
              ? `1ª mensalidade: no fim da cortesia. As próximas: ${diaVencimento ? `todo dia ${diaVencimento}` : "no dia escolhido"}.`
              : `1ª mensalidade: hoje, no cadastro (a loja libera quando for paga). As próximas: ${diaVencimento ? `todo dia ${diaVencimento}` : "no dia escolhido"}.${diaHoje > 28 ? " O vencimento vai até o dia 28." : ""}`
          }
        >
          <Select value={diaVencimento} onValueChange={setDiaVencimento}>
            <SelectTrigger id="diaVencimento" className="w-full" aria-describedby={campos.diaVencimento ? "diaVencimento-erro" : "diaVencimento-dica"} aria-invalid={campos.diaVencimento ? true : undefined}>
              <SelectValue placeholder="Escolha o dia" />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: 28 }, (_, i) => String(i + 1)).map((d) => (
                <SelectItem key={d} value={d}>
                  Todo dia {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field id="desconto" label="Desconto por mensalidade" opcional erro={campos.desconto}>
          <CurrencyInput id="desconto" value={desconto} onChange={setDesconto} disabled={!plano} max={valor} />
        </Field>
        <Field id="descontoMeses" label="Desconto por quantas mensalidades" opcional erro={campos.descontoMeses} dica="Vazio = em todas.">
          <Input
            {...ariaCampo("descontoMeses", campos.descontoMeses, "Vazio = em todas.")}
            value={descontoMeses}
            onChange={(e) => setDescontoMeses(e.target.value.replace(/\D/g, "").slice(0, 2))}
            inputMode="numeric"
            disabled={desconto === 0}
          />
        </Field>
        <Field id="cortesiaAte" label="Cortesia até" opcional erro={campos.cortesiaAte} dica="Para lojas piloto: funciona sem cobrança até esta data.">
          <Input {...ariaCampo("cortesiaAte", campos.cortesiaAte, "Para lojas piloto: funciona sem cobrança até esta data.")} type="date" value={cortesiaAte} onChange={(e) => setCortesiaAte(e.target.value)} />
        </Field>
        <Field
          id="observacao"
          label="Observação"
          opcional={!pedeObservacao}
          erro={campos.observacao}
          dica={pedeObservacao ? "Obrigatória com valor personalizado ou desconto: escreva o motivo." : "Fica no histórico da loja."}
          className="sm:col-span-2"
        >
          <Input {...ariaCampo("observacao", campos.observacao)} value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={300} />
        </Field>
      </Bloco>

      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" disabled={salvando}>
          {salvando && <Loader2Icon className="animate-spin" />}
          Cadastrar loja e gerar o link do dono
        </Button>
        <Button asChild variant="ghost">
          <Link href="/admin">Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
      <legend className="sr-only">{titulo}</legend>
      <h2 className="text-sm font-medium" aria-hidden>
        {titulo}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
