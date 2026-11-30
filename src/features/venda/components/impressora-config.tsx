"use client";

import { useSyncExternalStore } from "react";
import { CopyIcon, PrinterIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { cupomTexto, type CupomDados } from "../cupom";
import { COLUNAS, imprimirCupom, salvarConfigImpressora, useConfigImpressora, type Largura } from "../impressora";

const EXEMPLO: CupomDados = {
  loja: { nome: "Teste de impressão", cnpj: null, telefone: null },
  numero: 0,
  emitidoEm: "2026-01-01T12:00:00Z",
  operador: "Balcão PDV",
  funcionario: null,
  cliente: null,
  enderecoEntrega: null,
  itens: [{ nome: "Produto de exemplo", quantidade: 2000, unidade: "UN", preco: 1000, total: 2000, detalhe: null }],
  subtotal: 2000,
  desconto: 0,
  taxaEntrega: 0,
  total: 2000,
  pagamentos: [{ forma: "dinheiro", valor: 2000, recebido: 5000, troco: 3000 }],
};

const semInscricao = () => () => {};

/** Impressora DESTE computador: largura da bobina, impressão automática e teste. */
export function ImpressoraConfig() {
  const cfg = useConfigImpressora();
  const origem = useSyncExternalStore(semInscricao, () => window.location.origin, () => "https://seu-endereco");

  const destino = `"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --kiosk-printing --user-data-dir="C:\\BalcaoPDV\\chrome" --app=${origem}/vender`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(destino);
      toast.success("Destino do atalho copiado");
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Largura da bobina</legend>
          <div role="radiogroup" aria-label="Largura da bobina" className="grid grid-cols-2 gap-2">
            {([58, 80] as Largura[]).map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={cfg.largura === l}
                onClick={() => salvarConfigImpressora({ ...cfg, largura: l })}
                className={cn(
                  "flex flex-col items-start rounded-xl border bg-card px-4 py-3 text-left transition-colors hover:border-foreground/20",
                  cfg.largura === l && "border-brand bg-brand-soft ring-1 ring-brand",
                )}
              >
                <span className="num font-medium">{l} mm</span>
                <span className="text-xs text-muted-foreground">{COLUNAS[l]} caracteres por linha</span>
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-3">
          <label className="flex items-start justify-between gap-4 rounded-xl border px-4 py-3">
            <span className="flex flex-col">
              <span className="text-sm font-medium">Imprimir automaticamente</span>
              <span className="text-xs text-muted-foreground">Imprime o cupom assim que a venda é finalizada.</span>
            </span>
            <Switch checked={cfg.automatica} onCheckedChange={(automatica) => salvarConfigImpressora({ ...cfg, automatica })} aria-label="Imprimir automaticamente" />
          </label>
          <Button variant="outline" onClick={() => imprimirCupom(cfg.largura)}>
            <PrinterIcon /> Imprimir teste
          </Button>
        </div>
      </div>

      <pre className="cupom-papel max-h-56 w-fit max-w-full overflow-auto rounded-lg border bg-card p-3 font-mono text-[11px] leading-snug whitespace-pre" aria-label="Prévia do cupom">
        {cupomTexto(EXEMPLO, COLUNAS[cfg.largura])}
      </pre>

      <details className="group rounded-xl border bg-muted/40 px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">Imprimir sem a janela de confirmação (computador do caixa)</summary>
        <ol className="mt-3 flex list-decimal flex-col gap-2.5 pl-5 text-pretty text-muted-foreground">
          <li>
            <strong className="text-foreground">Instale a impressora térmica</strong> com o programa do fabricante e imprima uma página de teste pelo Windows.
          </li>
          <li>
            <strong className="text-foreground">Deixe ela como padrão:</strong> Configurações do Windows → Bluetooth e dispositivos → Impressoras e scanners →
            desligue “Permitir que o Windows gerencie minha impressora padrão” → clique na impressora térmica → <em>Definir como padrão</em>.
          </li>
          <li>
            <strong className="text-foreground">Ajuste o papel:</strong> na mesma tela, abra <em>Preferências de impressão</em> e escolha o papel de {cfg.largura} mm (bobina),
            com margens zero se houver a opção.
          </li>
          <li>
            <strong className="text-foreground">Crie o atalho:</strong> clique com o botão direito na área de trabalho → Novo → Atalho → cole o destino abaixo →
            Avançar → nome “Balcão PDV · Caixa” → Concluir.
            <div className="mt-2 flex items-start gap-2">
              <code className="block min-w-0 flex-1 overflow-x-auto rounded-md border bg-card px-2 py-1.5 font-mono text-[11px] whitespace-pre text-foreground">{destino}</code>
              <Button variant="outline" size="icon-sm" onClick={copiar} aria-label="Copiar destino do atalho"><CopyIcon /></Button>
            </div>
            <span className="mt-1 block text-xs">
              Se o Chrome estiver em “C:\Program Files (x86)\Google\Chrome\Application”, troque o começo do caminho. O
              <code className="mx-1">--user-data-dir</code> cria um Chrome só do caixa, assim a impressão direta funciona mesmo com outro Chrome aberto.
            </span>
          </li>
          <li>
            <strong className="text-foreground">Abra sempre pelo atalho.</strong> Na primeira vez, entre com seu e-mail e senha. Volte aqui, escolha a largura e ligue
            “Imprimir automaticamente”.
          </li>
          <li>
            <strong className="text-foreground">Teste:</strong> clique em “Imprimir teste”. O cupom deve sair direto, sem janela.
          </li>
        </ol>
      </details>
    </div>
  );
}
