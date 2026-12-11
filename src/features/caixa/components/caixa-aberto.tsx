"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { ArrowDownToLineIcon, ArrowUpFromLineIcon, LockIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/shared/currency-input";
import { ValorAjustavel } from "@/components/shared/valor-ajustavel";
import { ariaCampo, Field, FormAlert, SubmitButton, useErrosDeCampo } from "@/components/shared/form";
import { Money } from "@/components/shared/money";
import { formatDiaHora, formatHora } from "@/lib/format";
import { ESTADO_INICIAL } from "@/lib/forms";
import { formatBRL } from "@/lib/money";
import { FORMA_NOME, FORMAS, MOVIMENTO_NOME, recebidoNaForma, valorMovimento, type ResumoCaixa, type TipoMovimento } from "@/lib/pagamentos";
import { formatQuantidade } from "@/lib/quantity";
import { concluirFechamento, fecharCaixa, movimentarCaixa, type EstadoFechamento } from "../actions";
import { Diferenca } from "./diferenca";

type Movimento = { id: string; tipo: TipoMovimento; valor_centavos: number; motivo: string | null; created_at: string };

export function CaixaAberto({
  caixa,
  resumo,
  movimentos,
  rotuloFuncionario,
}: {
  caixa: { id: string; numero: number; aberto_em: string; diaAnterior?: boolean };
  resumo: ResumoCaixa;
  movimentos: Movimento[];
  rotuloFuncionario: string;
}) {
  const [movimento, setMovimento] = useState<"sangria" | "suprimento" | null>(null);
  const [fechando, setFechando] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Caixa nº <span className="num font-medium text-foreground">{caixa.numero}</span> ·{" "}
          {caixa.diaAnterior ? (
            <span className="num font-medium text-warning">aberto desde {formatDiaHora(caixa.aberto_em)}</span>
          ) : (
            <>
              aberto às <span className="num">{formatHora(caixa.aberto_em)}</span>
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setMovimento("suprimento")}>
            <ArrowDownToLineIcon /> Suprimento
          </Button>
          <Button variant="outline" onClick={() => setMovimento("sangria")}>
            <ArrowUpFromLineIcon /> Sangria
          </Button>
          <Button onClick={() => setFechando(true)}>
            <LockIcon /> Fechar caixa
          </Button>
        </div>
      </div>

      {/* 3 cartões lado a lado só com espaço; no tablet em pé ficam 2 por linha. */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Cartao rotulo="Dinheiro na gaveta (esperado)" destaque>
          {formatBRL(resumo.dinheiro_esperado)}
        </Cartao>
        <Cartao rotulo="Vendas" nota={`${resumo.vendas} ${resumo.vendas === 1 ? "venda" : "vendas"}${resumo.canceladas?.vendas ? ` · ${resumo.canceladas.vendas} ${resumo.canceladas.vendas === 1 ? "cancelada" : "canceladas"}` : ""}`}>
          {formatBRL(resumo.total_vendido)}
        </Cartao>
        <Cartao rotulo="Fundo de troco">{formatBRL(resumo.fundo)}</Cartao>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Bloco titulo="Por forma de pagamento" descricao="Confira com a maquininha e com o Pix recebido.">
          <ul className="flex flex-col divide-y text-sm">
            {FORMAS.map((f) => (
              <li key={f} className="flex justify-between gap-3 py-2.5">
                <span>{FORMA_NOME[f]}</span>
                <span className="flex flex-col items-end">
                  <span className="num font-medium">{formatBRL(resumo.por_forma[f] ?? 0)}</span>
                  {recebidoNaForma(resumo, f) > 0 && (
                    <span className="num text-xs text-muted-foreground">+ {formatBRL(recebidoNaForma(resumo, f))} de fiado recebido</span>
                  )}
                </span>
              </li>
            ))}
            {!!resumo.recebimentos?.quantidade && (
              <li className="flex justify-between gap-3 py-2.5 text-muted-foreground">
                <span>
                  Fiado recebido · {resumo.recebimentos.quantidade} {resumo.recebimentos.quantidade === 1 ? "pagamento" : "pagamentos"} (não é venda)
                </span>
                <span className="num">{formatBRL(resumo.recebimentos.total)}</span>
              </li>
            )}
          </ul>
        </Bloco>

        <Bloco titulo="Movimentos do caixa">
          <ul className="flex flex-col divide-y text-sm">
            <li className="flex justify-between py-2.5">
              <span>Abertura · fundo de troco</span>
              <Money value={resumo.fundo} />
            </li>
            {movimentos.map((m) => (
              <li key={m.id} className="flex justify-between gap-3 py-2.5">
                <span className="min-w-0 truncate">
                  {MOVIMENTO_NOME[m.tipo]} · <span className="num">{formatHora(m.created_at)}</span>
                  {m.motivo && <span className="text-muted-foreground"> · {m.motivo}</span>}
                </span>
                <Money value={valorMovimento(m.tipo, m.valor_centavos)} flow className="font-medium" />
              </li>
            ))}
            {!movimentos.length && <li className="py-2.5 text-muted-foreground">Nenhum movimento ainda.</li>}
          </ul>
        </Bloco>
      </div>

      {resumo.por_funcionario.length > 0 && <Acerto resumo={resumo} rotulo={rotuloFuncionario} />}

      <MovimentoDialog caixaId={caixa.id} tipo={movimento} onClose={() => setMovimento(null)} />
      <FecharDialog caixaId={caixa.id} resumo={resumo} aberto={fechando} onClose={() => setFechando(false)} rotuloFuncionario={rotuloFuncionario} />
    </div>
  );
}

function Cartao({ rotulo, nota, destaque, children }: { rotulo: string; nota?: string; destaque?: boolean; children: React.ReactNode }) {
  return (
    <div className="@container flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-4 shadow-card">
      <span className="text-[13px] text-muted-foreground">{rotulo}</span>
      <ValorAjustavel max={destaque ? "1.875rem" : "1.5rem"}>{children}</ValorAjustavel>
      {nota && <span className="text-xs text-muted-foreground">{nota}</span>}
    </div>
  );
}

function Bloco({ titulo, descricao, children }: { titulo: string; descricao?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card">
      <div>
        <h2 className="text-sm font-medium">{titulo}</h2>
        {descricao && <p className="text-xs text-muted-foreground">{descricao}</p>}
      </div>
      {children}
    </section>
  );
}

/** Acerto por frentista/vendedor: quanto cada um vendeu e em que forma. */
function Acerto({ resumo, rotulo }: { resumo: ResumoCaixa; rotulo: string }) {
  const temLitros = resumo.por_funcionario.some((f) => f.abastecimentos > 0);
  return (
    <Bloco titulo={`Acerto por ${rotulo.toLowerCase()}`} descricao="Quanto cada um vendeu neste caixa, por forma de pagamento.">
      <div className="relative -mx-1 overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-1 py-2 font-medium">{rotulo}</th>
              {temLitros && <th className="px-1 py-2 text-right font-medium">Litros</th>}
              {FORMAS.map((f) => (
                <th key={f} className="px-1 py-2 text-right font-medium">{FORMA_NOME[f]}</th>
              ))}
              <th className="px-1 py-2 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {resumo.por_funcionario.map((f) => (
              <tr key={f.funcionario_id}>
                <td className="px-1 py-2.5 font-medium">{f.nome}</td>
                {temLitros && (
                  <td className="num px-1 py-2.5 text-right text-muted-foreground">
                    {formatQuantidade(Math.round(f.litros * 1000), "L", { sufixo: false })}
                  </td>
                )}
                {FORMAS.map((forma) => (
                  <td key={forma} className="num px-1 py-2.5 text-right">{formatBRL(f.por_forma[forma] ?? 0)}</td>
                ))}
                <td className="num px-1 py-2.5 text-right font-semibold">{formatBRL(f.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Bloco>
  );
}

function MovimentoDialog({ caixaId, tipo, onClose }: { caixaId: string; tipo: "sangria" | "suprimento" | null; onClose: () => void }) {
  return (
    <Dialog open={tipo !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {tipo && <MovimentoForm key={tipo} caixaId={caixaId} tipo={tipo} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function MovimentoForm({ caixaId, tipo, onClose }: { caixaId: string; tipo: "sangria" | "suprimento"; onClose: () => void }) {
  const [estado, acao] = useActionState(movimentarCaixa, ESTADO_INICIAL);
  const [valor, setValor] = useState(0);
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);
  // Cada resultado é tratado uma vez só (a página se atualiza logo depois e recria onClose).
  const tratado = useRef<typeof estado | null>(null);

  useEffect(() => {
    if (estado.ok && tratado.current !== estado) {
      tratado.current = estado;
      toast.success(estado.mensagem);
      onClose();
    }
  }, [estado, onClose]);

  return (
    <form action={acao} onChange={onChange} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{tipo === "sangria" ? "Sangria" : "Suprimento"}</DialogTitle>
        <DialogDescription>
          {tipo === "sangria" ? "Dinheiro retirado da gaveta (ex.: levar ao cofre)." : "Dinheiro colocado na gaveta (ex.: mais troco)."}
        </DialogDescription>
      </DialogHeader>
      <FormAlert>{estado.erro}</FormAlert>
      <input type="hidden" name="caixa_id" value={caixaId} />
      <input type="hidden" name="tipo" value={tipo} />
      <input type="hidden" name="valor" value={valor} />
      <Field id="mov-valor" label="Valor" erro={c.valor}>
        <CurrencyInput id="mov-valor" value={valor} onChange={setValor} size="lg" autoFocus />
      </Field>
      <Field id="motivo" label="Motivo" opcional erro={c.motivo}>
        <Input {...ariaCampo("motivo", c.motivo)} placeholder={tipo === "sangria" ? "Ex.: levado ao cofre" : "Ex.: troco extra"} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Voltar</Button>
        <SubmitButton className="w-auto">Registrar {tipo}</SubmitButton>
      </DialogFooter>
    </form>
  );
}

function FecharDialog({
  caixaId,
  resumo,
  aberto,
  onClose,
  rotuloFuncionario,
}: {
  caixaId: string;
  resumo: ResumoCaixa;
  aberto: boolean;
  onClose: () => void;
  rotuloFuncionario: string;
}) {
  const [estado, acao] = useActionState<EstadoFechamento, FormData>(fecharCaixa, {});
  const [contado, setContado] = useState(0);
  // Quanto fica na gaveta para o próximo caixa. Enquanto a pessoa não mexe,
  // acompanha o fundo deste caixa (limitado ao que foi contado).
  const [deixadoEditado, setDeixadoEditado] = useState<number | null>(null);
  const deixado = deixadoEditado ?? Math.min(resumo.fundo, contado);
  const deixadoInvalido = deixado > contado;
  const [concluindo, startTransition] = useTransition();
  const { erros: c, onChange } = useErrosDeCampo(estado.campos);
  const final = estado.ok ? estado.resumo : undefined;

  function concluir() {
    startTransition(async () => {
      await concluirFechamento();
      onClose();
    });
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && (final ? concluir() : onClose())}>
      <DialogContent className="sm:max-w-lg">
        {final ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Caixa fechado</DialogTitle>
              <DialogDescription>Confira o resultado. Ele também fica no histórico de fechamentos.</DialogDescription>
            </DialogHeader>
            <ResultadoFechamento resumo={final} rotuloFuncionario={rotuloFuncionario} />
            <DialogFooter>
              <Button onClick={concluir} disabled={concluindo}>Concluir</Button>
            </DialogFooter>
          </div>
        ) : (
          <form action={acao} onChange={onChange} className="flex flex-col gap-4" noValidate>
            <DialogHeader>
              <DialogTitle>Fechar o caixa nº {resumo.numero}</DialogTitle>
              <DialogDescription>Conte o dinheiro da gaveta e informe o valor. Depois de fechado, não dá para vender neste caixa.</DialogDescription>
            </DialogHeader>
            <FormAlert>{estado.erro}</FormAlert>
            <ul className="flex flex-col divide-y rounded-lg border px-3 text-sm">
              {FORMAS.filter((f) => f !== "dinheiro").map((f) => (
                <li key={f} className="flex justify-between gap-3 py-2">
                  <span className="text-muted-foreground">
                    {FORMA_NOME[f]} (conferir)
                    {recebidoNaForma(resumo, f) > 0 && <span className="block text-xs">inclui {formatBRL(recebidoNaForma(resumo, f))} de fiado recebido</span>}
                  </span>
                  <span className="num">{formatBRL((resumo.por_forma[f] ?? 0) + recebidoNaForma(resumo, f))}</span>
                </li>
              ))}
              <li className="flex justify-between py-2 font-medium">
                <span>Dinheiro esperado na gaveta</span>
                <span className="num">{formatBRL(resumo.dinheiro_esperado)}</span>
              </li>
            </ul>
            <input type="hidden" name="caixa_id" value={caixaId} />
            <input type="hidden" name="contado" value={contado} />
            <Field id="contado-visivel" label="Dinheiro contado na gaveta" erro={c.contado}>
              <CurrencyInput id="contado-visivel" value={contado} onChange={setContado} size="lg" autoFocus />
            </Field>
            <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2.5 text-sm">
              <span className="text-muted-foreground">Diferença</span>
              <Diferenca valor={contado - resumo.dinheiro_esperado} />
            </div>
            <input type="hidden" name="deixado" value={deixado} />
            <Field
              id="deixado-visivel"
              label="Fica na gaveta para o próximo caixa"
              erro={deixadoInvalido ? "Não pode ser maior que o dinheiro contado." : c.deixado}
              dica={contado > 0 && !deixadoInvalido ? `Retirar da gaveta: ${formatBRL(contado - deixado)}. Vira a sugestão de fundo na próxima abertura.` : "Vira a sugestão de fundo na próxima abertura."}
            >
              <CurrencyInput id="deixado-visivel" value={deixado} onChange={setDeixadoEditado} />
            </Field>
            <Field id="observacao" label="Observação" opcional erro={c.observacao}>
              <Input {...ariaCampo("observacao", c.observacao)} placeholder="Ex.: faltou troco de R$ 0,50" />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Voltar</Button>
              <SubmitButton className="w-auto" disabled={deixadoInvalido}>Fechar caixa</SubmitButton>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ResultadoFechamento({ resumo, rotuloFuncionario }: { resumo: ResumoCaixa; rotuloFuncionario: string }) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <ul className="flex flex-col divide-y rounded-lg border px-3">
        <li className="flex justify-between py-2"><span>Fundo de troco</span><Money value={resumo.fundo} /></li>
        <li className="flex justify-between py-2"><span>Vendas em dinheiro</span><Money value={resumo.por_forma.dinheiro ?? 0} flow /></li>
        {recebidoNaForma(resumo, "dinheiro") > 0 && (
          <li className="flex justify-between py-2"><span>Fiado recebido em dinheiro</span><Money value={recebidoNaForma(resumo, "dinheiro")} flow /></li>
        )}
        <li className="flex justify-between py-2"><span>Suprimentos</span><Money value={resumo.suprimentos} flow /></li>
        <li className="flex justify-between py-2"><span>Sangrias</span><Money value={-resumo.sangrias} flow /></li>
        {!!resumo.devolucoes && (
          <li className="flex justify-between py-2"><span>Devoluções de vendas canceladas</span><Money value={-resumo.devolucoes} flow /></li>
        )}
        <li className="flex justify-between py-2 font-medium"><span>Esperado</span><Money value={resumo.dinheiro_esperado} /></li>
        <li className="flex justify-between py-2 font-medium"><span>Contado</span><Money value={resumo.contado ?? 0} /></li>
        <li className="flex justify-between py-2"><span>Diferença</span><Diferenca valor={resumo.diferenca ?? 0} /></li>
        {!!resumo.canceladas?.vendas && (
          <li className="flex justify-between py-2 text-muted-foreground">
            <span>{resumo.canceladas.vendas} {resumo.canceladas.vendas === 1 ? "venda cancelada" : "vendas canceladas"} (não contam)</span>
            <span className="num">{formatBRL(resumo.canceladas.total)}</span>
          </li>
        )}
        {resumo.deixado !== undefined && (
          <>
            <li className="flex justify-between py-2"><span>Ficou na gaveta (próximo fundo)</span><Money value={resumo.deixado} /></li>
            <li className="flex justify-between py-2 text-muted-foreground"><span>Retirado da gaveta</span><Money value={(resumo.contado ?? 0) - resumo.deixado} /></li>
          </>
        )}
      </ul>
      <ul className="flex flex-col divide-y rounded-lg border px-3">
        {FORMAS.filter((f) => f !== "dinheiro").map((f) => (
          <li key={f} className="flex justify-between gap-3 py-2">
            <span className="text-muted-foreground">{FORMA_NOME[f]}</span>
            <span className="flex flex-col items-end">
              <span className="num">{formatBRL(resumo.por_forma[f] ?? 0)}</span>
              {recebidoNaForma(resumo, f) > 0 && <span className="num text-xs text-muted-foreground">+ {formatBRL(recebidoNaForma(resumo, f))} de fiado</span>}
            </span>
          </li>
        ))}
        <li className="flex justify-between py-2 font-medium">
          <span>Total vendido · {resumo.vendas} {resumo.vendas === 1 ? "venda" : "vendas"}</span>
          <span className="num">{formatBRL(resumo.total_vendido)}</span>
        </li>
      </ul>
      {resumo.por_funcionario.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Acerto por {rotuloFuncionario.toLowerCase()}:{" "}
          {resumo.por_funcionario.map((f) => `${f.nome} ${formatBRL(f.total)}`).join(" · ")}
        </p>
      )}
    </div>
  );
}
