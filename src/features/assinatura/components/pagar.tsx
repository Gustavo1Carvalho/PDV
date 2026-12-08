"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2Icon, CopyIcon, CreditCardIcon, ExternalLinkIcon, FileTextIcon, Loader2Icon, MessageCircleIcon, QrCodeIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FormAlert } from "@/components/shared/form";
import { formatDia } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { abrirPagamento, verificarPagamento, type AbrirPagamento, type FormaAsaas } from "../actions";

/** De quanto em quanto tempo a tela pergunta se o pagamento caiu (e por quanto tempo no máximo). */
const INTERVALO_MS = 5_000;
const LIMITE_MS = 20 * 60_000;

type Props = {
  mensalidade: { id: string; valor: number; vencimento: string };
  outrasAbertas: number;
  /** Asaas configurado no servidor; sem ele, só o WhatsApp */
  online: boolean;
  whatsapp: string | null;
};

/** "Pagar": Pix (QR Code e copia e cola), boleto e cartão pelo Asaas, sem sair do sistema. */
export function PagarMensalidade({ mensalidade: m, outrasAbertas, online, whatsapp }: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5 shadow-card" aria-label="Pagar">
      <div className="flex flex-col gap-0.5">
        <h2 className="font-medium">
          Mensalidade em aberto: <span className="num">{formatBRL(m.valor)}</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          Vencimento {formatDia(m.vencimento)}
          {outrasAbertas > 0 && ` · mais ${outrasAbertas} em aberto`}.{" "}
          {online ? "Pague por Pix, boleto ou cartão. A loja é liberada assim que o pagamento cair." : "Fale com o Balcão PDV para pagar por Pix, boleto ou cartão."}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {whatsapp && (
          <Button asChild variant={online ? "ghost" : "default"}>
            <a href={whatsapp} target="_blank" rel="noopener noreferrer">
              <MessageCircleIcon /> {online ? "Falar no WhatsApp" : "Pagar pelo WhatsApp"}
            </a>
          </Button>
        )}
        {online && (
          <Button onClick={() => setAberto(true)}>
            <QrCodeIcon /> Pagar
          </Button>
        )}
        {!online && !whatsapp && <p className="text-sm text-muted-foreground">O contato para pagamento aparece aqui em breve.</p>}
      </div>
      {online && (
        <Dialog open={aberto} onOpenChange={setAberto}>
          {/* Coluna que encolhe (minmax(0,1fr)): conteúdo comprido nunca alarga a janela além da tela. */}
          <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-md">
            {aberto && <PagarDialogo m={m} whatsapp={whatsapp} onFechar={() => setAberto(false)} />}
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

type Carregado = Extract<AbrirPagamento, { ok: true; paga: false }>;

function PagarDialogo({ m, whatsapp, onFechar }: { m: Props["mensalidade"]; whatsapp: string | null; onFechar: () => void }) {
  const [forma, setForma] = useState<FormaAsaas>("pix");
  const [dados, setDados] = useState<Partial<Record<FormaAsaas, Carregado>>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [paga, setPaga] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [carregando, startCarregar] = useTransition();
  const [verificando, startVerificar] = useTransition();
  const pedidos = useRef(new Set<FormaAsaas>());

  const carregar = useCallback((f: FormaAsaas) => {
    if (pedidos.current.has(f)) return;
    pedidos.current.add(f);
    setErro(null);
    startCarregar(async () => {
      const r = await abrirPagamento({ mensalidadeId: m.id, forma: f });
      if (!r.ok) {
        pedidos.current.delete(f);
        setErro(r.erro);
        return;
      }
      if (r.paga) {
        setPaga(true);
        return;
      }
      setDados((d) => ({ ...d, [f]: r }));
    });
  }, [m.id]);

  useEffect(() => {
    carregar(forma);
  }, [forma, carregar]);

  // Pergunta de tempos em tempos se o pagamento caiu (Pix cai em segundos).
  useEffect(() => {
    if (paga) return;
    const inicio = Date.now();
    let ocupado = false;
    const t = setInterval(async () => {
      if (Date.now() - inicio > LIMITE_MS) return clearInterval(t);
      if (ocupado || document.hidden) return;
      ocupado = true;
      const r = await verificarPagamento(m.id).catch(() => null);
      ocupado = false;
      if (r?.ok && r.paga) setPaga(true);
    }, INTERVALO_MS);
    return () => clearInterval(t);
  }, [m.id, paga]);

  function jaPaguei() {
    setAviso(null);
    startVerificar(async () => {
      const r = await verificarPagamento(m.id);
      if (!r.ok) return setErro(r.erro);
      if (r.paga) return setPaga(true);
      setAviso("Ainda não recebemos o pagamento. O Pix costuma cair em segundos; o boleto, em até 3 dias úteis.");
    });
  }

  if (paga) {
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center" role="status">
        <CheckCircle2Icon className="size-12 text-positive" aria-hidden />
        <DialogHeader className="items-center">
          <DialogTitle>Pagamento confirmado!</DialogTitle>
          <DialogDescription>Sua loja está liberada. O comprovante fica na lista de mensalidades.</DialogDescription>
        </DialogHeader>
        <Button onClick={onFechar} className="mt-2">
          Fechar
        </Button>
      </div>
    );
  }

  const atual = dados[forma];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Pagar mensalidade</DialogTitle>
        <DialogDescription>
          <span className="num">{formatBRL(atual?.valor ?? m.valor)}</span> · vencimento {formatDia(m.vencimento)}
        </DialogDescription>
      </DialogHeader>

      <Tabs value={forma} onValueChange={(v) => setForma(v as FormaAsaas)}>
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="pix">
            <QrCodeIcon /> Pix
          </TabsTrigger>
          <TabsTrigger value="boleto">
            <FileTextIcon /> Boleto
          </TabsTrigger>
          <TabsTrigger value="cartao">
            <CreditCardIcon /> Cartão
          </TabsTrigger>
        </TabsList>
        <div className="min-h-64 pt-3">
          <FormAlert>
            {erro && (
              <>
                {erro}
                {whatsapp && (
                  <>
                    {" "}
                    <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
                      Falar no WhatsApp
                    </a>
                  </>
                )}
              </>
            )}
          </FormAlert>
          {!atual && !erro && (
            <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground" role="status">
              <Loader2Icon className="size-4 animate-spin" /> Preparando o pagamento…
            </p>
          )}
          <TabsContent value="pix">{atual?.detalhe.forma === "pix" && <Pix d={atual.detalhe} />}</TabsContent>
          <TabsContent value="boleto">{atual?.detalhe.forma === "boleto" && <Boleto d={atual.detalhe} />}</TabsContent>
          <TabsContent value="cartao">{atual?.detalhe.forma === "cartao" && <Cartao d={atual.detalhe} />}</TabsContent>
        </div>
      </Tabs>

      <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
        {carregando ? <Loader2Icon className="size-3.5 animate-spin" /> : <span className="size-2 animate-pulse rounded-full bg-brand" aria-hidden />}
        Assim que o pagamento cair, esta tela avisa sozinha.
      </p>
      {aviso && (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm" role="status">
          {aviso}
        </p>
      )}

      <DialogFooter className="gap-2">
        <Button variant="outline" onClick={jaPaguei} disabled={verificando}>
          {verificando ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Já paguei, verificar
        </Button>
        <Button variant="ghost" onClick={onFechar}>
          Fechar
        </Button>
      </DialogFooter>
    </div>
  );
}

async function copiar(texto: string, campo: HTMLElement | null, oQue: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success(`${oQue} copiado`);
  } catch {
    // Sem https (ex.: celular na rede local) o navegador não deixa copiar: seleciona para copiar à mão.
    if (campo) window.getSelection()?.selectAllChildren(campo);
    toast.error("Não foi possível copiar. O código ficou selecionado: copie manualmente.");
  }
}

function Pix({ d }: { d: { imagem: string; copiaECola: string } }) {
  const ref = useRef<HTMLParagraphElement>(null);
  return (
    <div className="flex flex-col items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem gerada pelo Asaas (data URL) */}
      <img src={d.imagem} alt="QR Code do Pix" width={208} height={208} className="size-52 rounded-lg border bg-white p-2" />
      <p className="text-center text-sm text-muted-foreground text-pretty">No app do banco, escolha Pix e leia o QR Code, ou use o Pix copia e cola.</p>
      <div className="flex w-full min-w-0 flex-col gap-2">
        {/* O código é longo e sem espaços: quebra em qualquer ponto, com rolagem se passar de 4 linhas. */}
        <p
          ref={ref}
          aria-label="Pix copia e cola"
          tabIndex={0}
          className="max-h-20 overflow-y-auto rounded-lg border bg-muted/40 px-3 py-2 font-mono text-xs leading-relaxed break-all select-all"
        >
          {d.copiaECola}
        </p>
        <Button variant="outline" className="w-full" onClick={() => copiar(d.copiaECola, ref.current, "Código Pix")}>
          <CopyIcon /> Copiar código
        </Button>
      </div>
    </div>
  );
}

function Boleto({ d }: { d: { linha: string; pdf: string | null } }) {
  const ref = useRef<HTMLParagraphElement>(null);
  return (
    <div className="flex flex-col gap-3">
      <p ref={ref} aria-label="Linha digitável do boleto" className="num rounded-lg border bg-muted/40 px-3 py-2.5 text-sm break-all select-all">
        {d.linha}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => copiar(d.linha, ref.current, "Linha do boleto")}>
          <CopyIcon /> Copiar linha
        </Button>
        {d.pdf && (
          <Button asChild variant="outline">
            <a href={d.pdf} target="_blank" rel="noopener noreferrer">
              <ExternalLinkIcon /> Abrir boleto (PDF)
            </a>
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground text-pretty">O boleto leva até 3 dias úteis para ser compensado. A loja é liberada quando o banco confirmar. Com pressa, prefira o Pix.</p>
    </div>
  );
}

function Cartao({ d }: { d: { url: string } }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-pretty">Você vai para a página segura do Asaas para digitar os dados do cartão. O Balcão PDV não vê nem guarda os dados do seu cartão.</p>
      <Button asChild className="w-fit">
        <a href={d.url} target="_blank" rel="noopener noreferrer">
          <CreditCardIcon /> Pagar com cartão
        </a>
      </Button>
      <p className="text-sm text-muted-foreground">Depois de pagar, volte para esta tela: ela avisa quando o pagamento for aprovado.</p>
    </div>
  );
}
