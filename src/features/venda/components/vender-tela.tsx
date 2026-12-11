"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { MinusIcon, PercentIcon, PlusIcon, ReceiptTextIcon, ScaleIcon, Trash2Icon, TruckIcon, UserIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { BigTotal } from "@/components/pdv/big-total";
import { CurrencyInput } from "@/components/shared/currency-input";
import { EmptyState } from "@/components/shared/empty-state";
import { Kbd } from "@/components/shared/kbd";
import { Money } from "@/components/shared/money";
import { useHotkey } from "@/hooks/use-hotkey";
import { itemDaEtiqueta, lerEtiqueta } from "@/lib/balanca";
import { formatBRL } from "@/lib/money";
import { formatQuantidade, isFracionavel, MIL } from "@/lib/quantity";
import { cn } from "@/lib/utils";
import { finalizarVenda } from "../actions";
import {
  adicionarAbastecimento,
  adicionarCaixa,
  adicionarEtiqueta,
  adicionarProduto,
  economiaCaixa,
  alterarQuantidade,
  limiteDesconto,
  montarPedido,
  precoLinha,
  quantidadeExibida,
  remover,
  totais,
  totalLinha,
  trocarModo,
  VENDA_VAZIA,
  type Linha,
  type Pagamento,
} from "../carrinho";
import type { CupomDados } from "../cupom";
import { useVenda } from "../store";
import type { BicoVenda, Categoria, ConfigVenda, Funcionario, ProdutoVenda } from "../tipos";
import { bipe, useLeitorCodigoBarras } from "../use-leitor";
import { BotaoCamera, CameraDialog } from "./camera-leitor";
import { Catalogo } from "./catalogo";
import { CodigoNovoDialog } from "./codigo-novo-dialog";
import { PainelCombustivel, type Medida } from "./combustivel";
import { ClienteDialog, CupomDialog, DescontoDialog, PesoDialog } from "./dialogos";
import { PagamentoDialog } from "./pagamento-dialog";

type DadosCatalogo = { produtos: ProdutoVenda[]; categorias: Categoria[]; bicos: BicoVenda[]; funcionarios: Funcionario[] };

export function VenderTela({ config, catalogo }: { config: ConfigVenda; catalogo: DadosCatalogo }) {
  const [venda, atualizar] = useVenda(config.lojaId);
  const busca = useRef<HTMLInputElement>(null);

  const [peso, setPeso] = useState<{ produto: ProdutoVenda; uid?: string; inicial?: number } | null>(null);
  const [descontoAberto, setDescontoAberto] = useState(false);
  const [clienteAberto, setClienteAberto] = useState(false);
  const [pagando, setPagando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [camera, setCamera] = useState(false);
  const [codigoNovo, setCodigoNovo] = useState<string | null>(null);
  const [cupom, setCupom] = useState<{ dados: CupomDados; troco: number } | null>(null);
  /** último cupom desta tela, para mostrar de novo (botão "Último cupom") */
  const [ultimoCupom, setUltimoCupom] = useState<CupomDados | null>(null);
  const [enviando, startEnvio] = useTransition();
  const [erroVenda, setErroVenda] = useState<string | null>(null);
  /** rede: o computador está sem internet; servidor: o sistema não respondeu (dá para tentar de novo) */
  const [falha, setFalha] = useState<"rede" | "servidor" | null>(null);

  const t = totais(venda);
  const limite = limiteDesconto(t.subtotal, config.papel, config.descontoMaxOperador);
  // Combustíveis na ordem dos bicos (bico 1 primeiro), como na pista.
  const primeiroBico = (id: string) => Math.min(999, ...catalogo.bicos.filter((b) => b.produtoId === id).map((b) => b.numero));
  const combustiveis = catalogo.produtos.filter((p) => p.combustivel).sort((a, b) => primeiroBico(a.id) - primeiroBico(b.id));
  const loja = catalogo.produtos.filter((p) => !p.combustivel);
  const ehPosto = config.segmento === "posto";
  const ehDistribuidora = config.segmento === "distribuidora";
  const temCombustivelNoCarrinho = venda.linhas.some((l) => l.combustivel);
  const algumDialogo = !!peso || descontoAberto || clienteAberto || pagando || cancelando || camera || codigoNovo !== null || !!cupom;

  // ── Foco sempre na busca (leitor de código de barras) ───────────────────────
  const focarBusca = useCallback(() => requestAnimationFrame(() => busca.current?.focus({ preventScroll: true })), []);
  useEffect(() => {
    if (!algumDialogo) focarBusca();
  }, [algumDialogo, focarBusca]);

  // ── Adicionar ───────────────────────────────────────────────────────────────
  function estoqueOk(p: ProdutoVenda, adicional: number) {
    if (!p.controlaEstoque || !p.estoqueContado || p.combustivel) return true;
    const noCarrinho = venda.linhas
      .filter((l) => l.produtoId === p.id)
      .reduce((s, l) => s + (l.modo === "CX" ? l.quantidade * (l.unidadesCaixa ?? 1) : l.quantidade), 0);
    if (p.estoque - noCarrinho - adicional >= 0) return true;
    const disponivel = formatQuantidade(Math.max(0, p.estoque - noCarrinho), p.unidade);
    if (config.vendaSemEstoque === "bloquear") {
      bipe("erro");
      toast.error(`Sem estoque de ${p.nome}`, { description: `Disponível: ${disponivel}. A loja está configurada para não vender sem estoque.` });
      return false;
    }
    toast.warning(`Estoque de ${p.nome} vai ficar negativo`, { id: `estoque-${p.id}`, description: `Disponível: ${disponivel}.` });
    return true;
  }

  function adicionar(p: ProdutoVenda) {
    if (p.combustivel) return;
    if (isFracionavel(p.unidade)) return setPeso({ produto: p });
    if (estoqueOk(p, MIL)) atualizar((v) => adicionarProduto(v, p));
  }

  function confirmarPeso(milesimos: number) {
    if (!peso) return;
    if (peso.uid) {
      atualizar((v) => alterarQuantidade(v, peso.uid!, milesimos));
    } else if (estoqueOk(peso.produto, milesimos)) {
      atualizar((v) => adicionarProduto(v, peso.produto, milesimos));
    }
    setPeso(null);
  }

  function adicionarCombustivel(p: ProdutoVenda, bico: BicoVenda, medida: Medida) {
    atualizar((v) => {
      const nova = adicionarAbastecimento(v, p, bico, medida);
      // Só um frentista cadastrado: já escolhe.
      return !nova.funcionarioId && catalogo.funcionarios.length === 1 ? { ...nova, funcionarioId: catalogo.funcionarios[0].id } : nova;
    });
  }

  function adicionarCx(p: ProdutoVenda) {
    if (estoqueOk(p, MIL * (p.unidadesCaixa ?? 1))) atualizar((v) => adicionarCaixa(v, p));
  }

  /** Código lido (busca, leitor USB fora da busca ou câmera): produto, etiqueta de balança ou código novo. */
  function lerCodigo(codigo: string) {
    const p = catalogo.produtos.find((x) => x.codigos.includes(codigo));
    if (p) {
      bipe("ok");
      adicionar(p);
      return;
    }
    const etiqueta = lerEtiqueta(codigo, config.balanca);
    if (etiqueta) {
      const pesado = catalogo.produtos.find((x) => x.codigoBalanca === etiqueta.codigoProduto);
      if (!pesado) {
        bipe("erro");
        toast.error("Etiqueta de balança sem produto", {
          description: `Nenhum produto com o código de balança ${etiqueta.codigoProduto}. Cadastre o código no produto, em Produtos.`,
        });
        return;
      }
      const item = itemDaEtiqueta(etiqueta.valor, config.balanca.tipo, pesado.preco);
      if (estoqueOk(pesado, item.quantidade)) {
        bipe("ok");
        atualizar((v) => adicionarEtiqueta(v, pesado, codigo, item));
      }
      return;
    }
    bipe("erro");
    setCodigoNovo(codigo);
  }

  /** Código vindo do leitor USB (fora da busca) ou da câmera. */
  function processarCodigo(codigo: string) {
    if (algumDialogo && !camera) {
      toast("Feche a janela aberta para adicionar produtos.");
      return;
    }
    setCamera(false);
    lerCodigo(codigo);
  }
  useLeitorCodigoBarras(busca, processarCodigo);

  // ── Finalizar ───────────────────────────────────────────────────────────────
  function abrirPagamento() {
    if (!venda.linhas.length) return toast("Adicione produtos para finalizar.");
    if (temCombustivelNoCarrinho && !venda.funcionarioId) return toast.error(`Escolha o ${config.rotuloFuncionario.toLowerCase()}.`);
    if (venda.entrega.ativa && !venda.cliente) return toast.error("Entrega exige um cliente.");
    if (venda.entrega.ativa && !venda.entrega.endereco.trim()) return toast.error("Informe o endereço de entrega.");
    if (t.desconto > limite) return toast.error("Desconto acima do seu limite.");
    setErroVenda(null);
    setFalha(null);
    setPagando(true);
  }

  function confirmar(pagamentos: Pagamento[]) {
    setErroVenda(null);
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setFalha("rede");
      return;
    }
    const pedido = montarPedido(config.lojaId, venda, pagamentos);
    startEnvio(async () => {
      try {
        const r = await finalizarVenda(pedido);
        if (!r.ok) {
          setFalha(r.passageira ? "servidor" : null);
          setErroVenda(r.passageira ? null : r.erro);
          return;
        }
        atualizar(() => VENDA_VAZIA);
        setPagando(false);
        setFalha(null);
        setCupom({ dados: r.cupom, troco: r.troco });
        setUltimoCupom(r.cupom);
        if (r.repetida) toast.info("Esta venda já estava registrada", { description: "A conexão caiu antes da confirmação. Nada foi duplicado." });
        if (r.avisoCredito) toast.warning("Venda acima do limite de crédito", { description: r.avisoCredito, duration: 10_000 });
        for (const a of r.avisos) toast.warning(`Estoque negativo: ${a.produto}`, { description: `Saldo agora: ${a.estoque}` });
      } catch {
        // Sem resposta do servidor: o carrinho e a chave continuam guardados.
        setFalha(typeof navigator !== "undefined" && !navigator.onLine ? "rede" : "servidor");
      }
    });
  }

  // ── Atalhos ─────────────────────────────────────────────────────────────────
  useHotkey("F2", () => focarBusca());
  useHotkey("F4", () => !algumDialogo && abrirPagamento());
  useHotkey("Escape", () => !algumDialogo && venda.linhas.length > 0 && setCancelando(true));
  // Só F2, F4 e F8: no Chrome e no Edge, F1, F3, F5, F6, F7, F9, F10, F11 e F12
  // são do navegador (ajuda, localizar, recarregar, barra de endereço,
  // navegação por cursor, leitor imersivo…). Todo atalho tem botão na tela.
  useHotkey("F8", () => !algumDialogo && !venda.cliente && setClienteAberto(true));

  // + / − mudam a quantidade do último item; Delete tira o último item.
  // Só com a busca vazia (ou fora de um campo), para não atrapalhar a digitação.
  const ultima = venda.linhas.at(-1);
  function maisUm(l: Linha) {
    const p = catalogo.produtos.find((x) => x.id === l.produtoId);
    const base = l.modo === "CX" ? MIL * (l.unidadesCaixa ?? 1) : MIL;
    if (!p || estoqueOk(p, base)) atualizar((v) => alterarQuantidade(v, l.uid, l.quantidade + MIL));
  }
  const editavel = (l: Linha) => !l.combustivel && !l.etiqueta && !(isFracionavel(l.unidade) && l.modo === "UN");
  const teclasCarrinho = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    teclasCarrinho.current = (e) => {
      if (algumDialogo || e.ctrlKey || e.altKey || e.metaKey || !["+", "-", "Delete"].includes(e.key)) return;
      const alvo = e.target as HTMLElement | null;
      const campo = alvo?.closest("input, textarea, select, [contenteditable=true]");
      if (campo && !(campo === busca.current && busca.current.value === "")) return;
      if (!ultima) return;
      e.preventDefault();
      if (e.key === "Delete") atualizar((v) => remover(v, ultima.uid));
      else if (!editavel(ultima)) toast("Este item não muda com + e −.", { description: "Toque no item para corrigir." });
      else if (e.key === "+") maisUm(ultima);
      else atualizar((v) => alterarQuantidade(v, ultima.uid, ultima.quantidade - MIL));
    };
  });
  useEffect(() => {
    const ouvir = (e: KeyboardEvent) => teclasCarrinho.current(e);
    window.addEventListener("keydown", ouvir);
    return () => window.removeEventListener("keydown", ouvir);
  }, []);

  const painelExtras = (
    <div className="flex flex-col gap-2">
      {(ehPosto || catalogo.funcionarios.length > 0) && (
        <div className="flex items-center gap-2">
          <Label htmlFor="funcionario" className="w-24 shrink-0 text-xs text-muted-foreground">{config.rotuloFuncionario}</Label>
          <Select value={venda.funcionarioId ?? "nenhum"} onValueChange={(v) => atualizar((x) => ({ ...x, funcionarioId: v === "nenhum" ? null : v }))}>
            <SelectTrigger id="funcionario" className="h-9 flex-1 pointer-coarse:h-11" aria-invalid={(temCombustivelNoCarrinho && !venda.funcionarioId) || undefined}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="nenhum">{catalogo.funcionarios.length ? "Escolher…" : `Nenhum ${config.rotuloFuncionario.toLowerCase()} cadastrado`}</SelectItem>
              {catalogo.funcionarios.map((f) => (
                <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {venda.cliente ? (
          <span className="flex h-9 min-w-0 items-center gap-1.5 rounded-lg border bg-muted/50 pr-1 pl-2.5 text-sm pointer-coarse:h-11">
            <UserIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{venda.cliente.nome}</span>
            <Button variant="ghost" size="icon-xs" aria-label="Remover cliente" onClick={() => atualizar((v) => ({ ...v, cliente: null }))}>
              <XIcon />
            </Button>
          </span>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setClienteAberto(true)}>
            <UserIcon /> Cliente <Kbd className="pointer-coarse:hidden">F8</Kbd>
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => setDescontoAberto(true)} disabled={!venda.linhas.length}>
          <PercentIcon /> {t.desconto ? `Desconto ${formatBRL(t.desconto)}` : "Desconto"}
        </Button>
        {ultimoCupom && (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setCupom({ dados: ultimoCupom, troco: 0 })}>
            <ReceiptTextIcon /> Último cupom
          </Button>
        )}
        {ehDistribuidora && (
          <label className="flex h-8 items-center gap-2 rounded-lg border px-2.5 text-sm pointer-coarse:h-11">
            <TruckIcon className="size-4 text-muted-foreground" /> Entrega
            <Switch
              checked={venda.entrega.ativa}
              onCheckedChange={(ativa) =>
                atualizar((v) => ({ ...v, entrega: { ...v.entrega, ativa, endereco: v.entrega.endereco || v.cliente?.endereco || "" } }))
              }
            />
          </label>
        )}
      </div>
      {venda.entrega.ativa && (
        <div className="grid animate-fade-up grid-cols-[1fr_8rem] gap-2">
          <Input
            aria-label="Endereço de entrega"
            placeholder="Endereço de entrega"
            value={venda.entrega.endereco}
            onChange={(e) => atualizar((v) => ({ ...v, entrega: { ...v.entrega, endereco: e.target.value } }))}
          />
          <CurrencyInput aria-label="Taxa de entrega" value={venda.entrega.taxa} onChange={(taxa) => atualizar((v) => ({ ...v, entrega: { ...v.entrega, taxa } }))} />
        </div>
      )}
    </div>
  );

  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)] gap-4 pb-24 lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)] lg:pb-0"
      onPointerUp={(e) => {
        // Tocou fora de um campo: devolve o foco à busca (para o leitor).
        const alvo = e.target as HTMLElement;
        if (!algumDialogo && !alvo.closest("input, textarea, select, [role=combobox], [role=listbox], [data-slot=select-content]")) focarBusca();
      }}
    >
      {/* ── Catálogo ─────────────────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-col gap-4">
        {ehPosto && <PainelCombustivel combustiveis={combustiveis} bicos={catalogo.bicos} onAdicionar={adicionarCombustivel} />}
        {ehPosto && <h2 className="px-1 text-xs font-medium tracking-wider text-muted-foreground uppercase">Conveniência</h2>}
        <Catalogo
          ref={busca}
          produtos={loja}
          categorias={catalogo.categorias}
          mostrarCaixa={ehDistribuidora}
          onAdicionar={adicionar}
          onAdicionarCaixa={ehDistribuidora ? adicionarCx : undefined}
          onCodigoLido={lerCodigo}
          acaoExtra={<BotaoCamera onClick={() => setCamera(true)} />}
        />
      </div>

      {/* ── Carrinho ─────────────────────────────────────────────────────── */}
      <aside id="carrinho" className="flex min-w-0 flex-col gap-4 rounded-2xl border bg-card p-4 shadow-card lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start" aria-label="Carrinho">
        <BigTotal value={t.total} detail={`${venda.linhas.length} ${venda.linhas.length === 1 ? "item" : "itens"}`} />

        <div className="-mx-2 min-h-32 flex-1 overflow-y-auto border-y py-1">
          {venda.linhas.length ? (
            <ul className="flex flex-col divide-y">
              {venda.linhas.map((l) => (
                <LinhaCarrinho
                  key={l.uid}
                  linha={l}
                  onMenos={() => atualizar((v) => alterarQuantidade(v, l.uid, l.quantidade - MIL))}
                  onMais={() => maisUm(l)}
                  onPeso={() => {
                    const p = catalogo.produtos.find((x) => x.id === l.produtoId);
                    if (p) setPeso({ produto: p, uid: l.uid, inicial: l.quantidade });
                  }}
                  onModo={(m) => atualizar((v) => trocarModo(v, l.uid, m))}
                  onRemover={() => atualizar((v) => remover(v, l.uid))}
                />
              ))}
            </ul>
          ) : (
            <EmptyState illustration="carrinho" title="Carrinho vazio" description="Leia um código de barras ou toque em um produto." className="py-6" />
          )}
        </div>

        {painelExtras}

        {(t.desconto > 0 || t.taxa > 0) && (
          <ul className="flex flex-col gap-1 text-sm">
            <li className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><Money value={t.subtotal} /></li>
            {t.desconto > 0 && <li className="flex justify-between"><span className="text-muted-foreground">Desconto</span><Money value={-t.desconto} /></li>}
            {t.taxa > 0 && <li className="flex justify-between"><span className="text-muted-foreground">Taxa de entrega</span><Money value={t.taxa} /></li>}
          </ul>
        )}

        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Button size="xl" onClick={abrirPagamento} disabled={!venda.linhas.length}>
            Finalizar venda <Kbd>F4</Kbd>
          </Button>
          <Button size="xl" variant="outline" className="font-medium" onClick={() => setCancelando(true)} disabled={!venda.linhas.length}>
            Cancelar <Kbd>Esc</Kbd>
          </Button>
        </div>
        <LegendaAtalhos />
      </aside>

      {/* Celular/tablet em pé: total e finalizar sempre à mão. */}
      {venda.linhas.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-background/95 px-4 py-2.5 backdrop-blur md:bottom-0 lg:hidden">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <a href="#carrinho" className="flex min-w-0 flex-1 flex-col">
              <span className="text-xs text-muted-foreground">{venda.linhas.length} {venda.linhas.length === 1 ? "item" : "itens"} · ver carrinho</span>
              <span className="num text-xl leading-tight font-semibold">{formatBRL(t.total)}</span>
            </a>
            <Button size="lg" onClick={abrirPagamento}>Finalizar</Button>
          </div>
        </div>
      )}

      {/* ── Diálogos ─────────────────────────────────────────────────────── */}
      <PesoDialog produto={peso?.produto ?? null} inicial={peso?.inicial} onConfirmar={confirmarPeso} onClose={() => setPeso(null)} />
      <DescontoDialog
        key={descontoAberto ? "aberto" : "fechado"}
        aberto={descontoAberto}
        subtotal={t.subtotal}
        atual={venda.desconto}
        limite={limite}
        limitado={config.papel === "operador"}
        onAplicar={(d) => {
          atualizar((v) => ({ ...v, desconto: d }));
          setDescontoAberto(false);
        }}
        onClose={() => setDescontoAberto(false)}
      />
      <ClienteDialog
        aberto={clienteAberto}
        onEscolher={(c) => {
          atualizar((v) => ({
            ...v,
            cliente: { id: c.id, nome: c.nome, endereco: c.endereco },
            entrega: { ...v.entrega, endereco: v.entrega.endereco || c.endereco || "" },
          }));
          setClienteAberto(false);
        }}
        onClose={() => setClienteAberto(false)}
      />
      <CameraDialog aberto={camera} onCodigo={processarCodigo} onClose={() => setCamera(false)} />
      <CodigoNovoDialog
        codigo={codigoNovo}
        podeCadastrar={config.papel !== "operador"}
        produtos={loja}
        categorias={catalogo.categorias}
        onPronto={(p) => {
          setCodigoNovo(null);
          toast.success("Código cadastrado", { description: `${p.nome} já está no carrinho.` });
          adicionar(p);
        }}
        onClose={() => setCodigoNovo(null)}
      />
      <PagamentoDialog
        aberto={pagando}
        total={t.total}
        cliente={venda.cliente}
        gerente={config.papel !== "operador"}
        enviando={enviando}
        erro={erroVenda}
        falha={falha}
        onConfirmar={confirmar}
        onClose={() => setPagando(false)}
      />
      <CupomDialog cupom={cupom?.dados ?? null} troco={cupom?.troco ?? 0} onNovaVenda={() => setCupom(null)} />

      <Dialog open={cancelando} onOpenChange={setCancelando}>
        <DialogContent className="sm:max-w-sm">
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              atualizar(() => VENDA_VAZIA);
              setCancelando(false);
              toast("Venda cancelada", { description: "O carrinho foi esvaziado." });
            }}
          >
            <DialogHeader>
              <DialogTitle>Cancelar esta venda?</DialogTitle>
              <DialogDescription>Os {venda.linhas.length} itens saem do carrinho. Nada foi registrado ainda.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCancelando(false)}>Voltar</Button>
              <Button type="submit" variant="destructive" autoFocus>Cancelar venda</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Linha discreta com os atalhos (só em quem tem teclado: some no toque). */
function LegendaAtalhos() {
  const atalhos: [string, string][] = [
    ["F2", "buscar"],
    ["F4", "pagar"],
    ["F8", "cliente"],
    ["+ −", "quantidade"],
    ["Del", "tira o último"],
    ["Esc", "cancelar"],
  ];
  return (
    <p className="-mt-1 hidden flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground lg:flex pointer-coarse:hidden" aria-label="Atalhos do teclado">
      {atalhos.map(([tecla, o]) => (
        <span key={tecla} className="flex items-center gap-1">
          <Kbd>{tecla}</Kbd> {o}
        </span>
      ))}
    </p>
  );
}

function LinhaCarrinho({
  linha: l,
  onMenos,
  onMais,
  onPeso,
  onModo,
  onRemover,
}: {
  linha: Linha;
  onMenos: () => void;
  onMais: () => void;
  onPeso: () => void;
  onModo: (m: "UN" | "CX") => void;
  onRemover: () => void;
}) {
  const unidade = l.modo === "CX" ? "CX" : l.unidade;
  const fracionado = !l.combustivel && !l.etiqueta && isFracionavel(l.unidade) && l.modo === "UN";
  const economia = l.modo === "CX" ? economiaCaixa(l.unidadesCaixa, l.preco, l.precoCaixa) * (l.quantidade / MIL) : 0;
  return (
    <li className="flex animate-item-in items-center gap-2 rounded-lg px-2 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-sm font-medium" title={l.nome}>{l.nome}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {l.unidadesCaixa && !l.combustivel && (
            <span role="radiogroup" aria-label="Vender por" className="flex rounded-md border bg-muted/60 p-0.5 text-[11px] font-medium">
              {(["UN", "CX"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={l.modo === m}
                  onClick={() => onModo(m)}
                  className={cn("h-5 rounded-[5px] px-2 text-muted-foreground pointer-coarse:h-9 pointer-coarse:px-3", l.modo === m && "bg-card text-foreground shadow-card")}
                >
                  {m}
                </button>
              ))}
            </span>
          )}
          <span className="num truncate text-xs text-muted-foreground">
            {formatQuantidade(quantidadeExibida(l), unidade)} × {formatBRL(precoLinha(l))}
            {l.modo === "CX" && l.unidadesCaixa && ` (${l.unidadesCaixa} un)`}
            {l.combustivel && ` · bico ${l.combustivel.bicoNumero}`}
            {l.etiqueta && " · etiqueta da balança"}
          </span>
          {economia > 0 && <span className="num w-full text-xs text-positive">economia de {formatBRL(economia)}</span>}
        </span>
      </div>

      {!l.combustivel &&
        !l.etiqueta &&
        (fracionado ? (
          <Button variant="outline" size="icon-sm" aria-label="Corrigir peso" onClick={onPeso}>
            <ScaleIcon />
          </Button>
        ) : (
          <div className="flex items-center">
            <Button variant="ghost" size="icon-sm" aria-label="Diminuir" onClick={onMenos}><MinusIcon /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Aumentar" onClick={onMais}><PlusIcon /></Button>
          </div>
        ))}

      <span key={l.quantidade} className="num w-20 animate-bump text-right text-sm font-semibold">{formatBRL(totalLinha(l))}</span>

      <Button variant="ghost" size="icon-sm" aria-label={`Remover ${l.nome}`} onClick={onRemover} className="text-muted-foreground hover:text-negative">
        <Trash2Icon />
      </Button>
    </li>
  );
}
