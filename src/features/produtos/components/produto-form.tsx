"use client";

import { useState, useTransition } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { CurrencyInput } from "@/components/shared/currency-input";
import { Field, FormAlert } from "@/components/shared/form";
import { QuantityInput } from "@/components/shared/quantity-input";
import { AVISO_CODIGO_ERRADO, codigoSuspeito } from "@/lib/codigo-barras";
import { formatPercent } from "@/lib/format";
import { formatBRL, margem } from "@/lib/money";
import { cn } from "@/lib/utils";
import { economiaCaixa } from "@/features/venda/carrinho";
import { movimentarEstoque, salvarProduto } from "../actions";
import type { CategoriaGestao, ProdutoGestao } from "../queries";
import { CodigosProduto } from "./codigos-produto";

const SEM_CATEGORIA = "__nenhuma__";

/** Cadastro (produto = "novo") ou edição de um produto. */
export function ProdutoDialog({
  produto,
  categorias,
  veCusto,
  digitosBalanca,
  mostrarBalanca,
  onClose,
}: {
  produto: ProdutoGestao | "novo" | null;
  categorias: CategoriaGestao[];
  veCusto: boolean;
  digitosBalanca: number;
  mostrarBalanca: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={produto !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        {produto !== null && (
          <Formulario
            key={produto === "novo" ? "novo" : produto.id}
            produto={produto === "novo" ? null : produto}
            categorias={categorias}
            veCusto={veCusto}
            digitosBalanca={digitosBalanca}
            mostrarBalanca={mostrarBalanca}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({
  produto: p,
  categorias,
  veCusto,
  digitosBalanca,
  mostrarBalanca,
  onClose,
}: {
  produto: ProdutoGestao | null;
  categorias: CategoriaGestao[];
  veCusto: boolean;
  digitosBalanca: number;
  mostrarBalanca: boolean;
  onClose: () => void;
}) {
  const combustivel = p?.combustivel ?? false;
  const [nome, setNome] = useState(p?.nome ?? "");
  const [categoriaId, setCategoriaId] = useState<string | null>(p?.categoriaId ?? null);
  const [unidade, setUnidade] = useState<"UN" | "KG" | "L">(p?.unidade ?? "UN");
  const [preco, setPreco] = useState(p?.preco ?? 0);
  const [custo, setCusto] = useState(p?.custo ?? 0);
  // só no cadastro: na edição, os códigos têm a seção própria
  const [codigoBarras, setCodigoBarras] = useState("");
  const [codigoConferido, setCodigoConferido] = useState<string | null>(null);
  const [codigoBalanca, setCodigoBalanca] = useState(p?.codigoBalanca ?? "");
  const [temCaixa, setTemCaixa] = useState(!!p?.unidadesCaixa);
  const [unidadesCaixa, setUnidadesCaixa] = useState(p?.unidadesCaixa ?? 12);
  const [precoCaixa, setPrecoCaixa] = useState(p?.precoCaixa ?? 0);
  const [estoqueMinimo, setEstoqueMinimo] = useState(p?.estoqueMinimo ?? 0);
  const [controlaEstoque, setControlaEstoque] = useState(p?.controlaEstoque ?? true);
  const [ativo, setAtivo] = useState(p?.ativo ?? true);
  const [estoqueInicial, setEstoqueInicial] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();

  const m = veCusto ? margem(preco, custo) : null;
  const economia = temCaixa ? economiaCaixa(unidadesCaixa, preco, precoCaixa) : 0;
  const caixaMaisCara = temCaixa && precoCaixa > 0 && precoCaixa > unidadesCaixa * preco;

  const codigoNovo = p ? "" : codigoBarras.trim();
  const suspeito = codigoNovo !== "" && codigoSuspeito(codigoNovo);

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    // Dígito verificador não bate: avisa antes; o segundo envio confirma.
    if (suspeito && codigoConferido !== codigoNovo) {
      setCodigoConferido(codigoNovo);
      setErro(`${AVISO_CODIGO_ERRADO} Se o código ${codigoNovo} estiver certo, toque de novo em Cadastrar produto.`);
      return;
    }
    startSalvar(async () => {
      const r = await salvarProduto({
        id: p?.id,
        nome,
        categoriaId,
        codigoBarras: codigoNovo || null,
        codigoBalanca: unidade === "KG" ? codigoBalanca.trim() || null : null,
        unidade,
        preco,
        custo: veCusto ? custo : null,
        estoqueMinimo,
        controlaEstoque,
        unidadesCaixa: unidade === "UN" && temCaixa ? unidadesCaixa : null,
        precoCaixa: unidade === "UN" && temCaixa ? precoCaixa : null,
        ativo,
      });
      if (!r.ok) return setErro(r.erro);
      // Produto novo com estoque informado: já registra a contagem.
      if (!p && estoqueInicial !== null && controlaEstoque) {
        const c = await movimentarEstoque({ tipo: "contagem", produtoId: r.dados.id, quantidade: estoqueInicial, motivo: "Estoque inicial" });
        if (!c.ok) toast.warning("Produto cadastrado, mas o estoque não foi registrado", { description: c.erro });
      }
      toast.success(r.mensagem);
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{p ? "Editar produto" : "Novo produto"}</DialogTitle>
        <DialogDescription>
          {combustivel ? "Combustível: nome, preço e custo. O estoque fica nos tanques." : "O estoque muda por entrada, contagem ou ajuste, não por aqui."}
        </DialogDescription>
      </DialogHeader>
      <FormAlert>{erro}</FormAlert>

      <Field id="prod-nome" label="Nome">
        <Input id="prod-nome" value={nome} onChange={(e) => setNome(e.target.value)} autoFocus={!p} placeholder="Ex.: Biscoito recheado 140 g" maxLength={120} />
      </Field>

      {!combustivel && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="prod-categoria" label="Categoria">
            <Select value={categoriaId ?? SEM_CATEGORIA} onValueChange={(v) => setCategoriaId(v === SEM_CATEGORIA ? null : v)}>
              <SelectTrigger id="prod-categoria" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM_CATEGORIA}>Sem categoria</SelectItem>
                {categorias.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="prod-unidade" label="Vendido por">
            <div id="prod-unidade" role="radiogroup" aria-label="Vendido por" className="flex h-9 rounded-lg border bg-muted/60 p-0.5 text-sm font-medium pointer-coarse:h-11">
              {(["UN", "KG"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  role="radio"
                  aria-checked={unidade === u}
                  onClick={() => setUnidade(u)}
                  className={cn("flex-1 rounded-md text-muted-foreground", unidade === u && "bg-card text-foreground shadow-card")}
                >
                  {u === "UN" ? "Unidade" : "Quilo"}
                </button>
              ))}
            </div>
          </Field>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="prod-preco" label={unidade === "KG" ? "Preço por quilo" : unidade === "L" ? "Preço por litro" : "Preço de venda"}>
          <CurrencyInput id="prod-preco" value={preco} onChange={setPreco} />
        </Field>
        {veCusto && (
          <Field
            id="prod-custo"
            label={unidade === "KG" ? "Custo por quilo" : unidade === "L" ? "Custo por litro" : "Custo"}
            dica={m === null ? "Preencha o preço para ver a margem." : `Margem: ${formatPercent(m)}. A entrada de mercadoria atualiza pelo custo médio.`}
          >
            <CurrencyInput id="prod-custo" value={custo} onChange={setCusto} />
          </Field>
        )}
      </div>

      {!combustivel && (
        <>
          {p && <CodigosProduto produtoId={p.id} iniciais={p.codigos} podeRemover />}

          {(!p || (unidade === "KG" && mostrarBalanca)) && (
            <div className="grid gap-4 sm:grid-cols-2">
              {!p && (
                <Field id="prod-codigo" label="Código de barras" opcional dica={suspeito ? undefined : "Depois de cadastrar, você pode acrescentar outros códigos."}>
                  <Input
                    id="prod-codigo"
                    value={codigoBarras}
                    onChange={(e) => setCodigoBarras(e.target.value.replace(/\s/g, ""))}
                    placeholder="Leia com o leitor ou digite"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={40}
                    aria-describedby={suspeito ? "prod-codigo-aviso" : undefined}
                    onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} // o leitor manda Enter: não envia o formulário
                  />
                  {suspeito && (
                    <p id="prod-codigo-aviso" role="alert" className="flex items-start gap-1.5 text-xs text-warning">
                      <TriangleAlertIcon className="mt-px size-3.5 shrink-0" /> {AVISO_CODIGO_ERRADO}
                    </p>
                  )}
                </Field>
              )}
              {unidade === "KG" && mostrarBalanca && (
                <Field id="prod-balanca" label="Código na balança" opcional dica={`${digitosBalanca} dígitos, igual ao cadastrado na balança.`}>
                  <Input
                    id="prod-balanca"
                    value={codigoBalanca}
                    onChange={(e) => setCodigoBalanca(e.target.value.replace(/\D/g, "").slice(0, digitosBalanca))}
                    inputMode="numeric"
                    placeholder={"0".repeat(digitosBalanca - 1) + "1"}
                  />
                </Field>
              )}
            </div>
          )}

          {unidade === "UN" && (
            <div className="flex flex-col gap-3 rounded-xl border p-3">
              <label className="flex items-center justify-between gap-3 text-sm font-medium">
                Também vende por caixa
                <Switch checked={temCaixa} onCheckedChange={setTemCaixa} />
              </label>
              {temCaixa && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="prod-ucx" label="Unidades na caixa">
                    <QuantityInput id="prod-ucx" unidade="UN" value={unidadesCaixa * 1000} onChange={(m) => setUnidadesCaixa(Math.round(m / 1000))} />
                  </Field>
                  <Field
                    id="prod-pcx"
                    label="Preço da caixa"
                    dica={
                      caixaMaisCara
                        ? "A caixa está mais cara que as unidades avulsas."
                        : economia > 0
                          ? `${unidadesCaixa} × ${formatBRL(preco)} = ${formatBRL(unidadesCaixa * preco)} → economia de ${formatBRL(economia)}`
                          : undefined
                    }
                  >
                    <CurrencyInput id="prod-pcx" value={precoCaixa} onChange={setPrecoCaixa} />
                  </Field>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="prod-minimo" label="Estoque mínimo" dica="Abaixo disso, o produto aparece como estoque baixo.">
              <QuantityInput id="prod-minimo" unidade={unidade} value={estoqueMinimo} onChange={setEstoqueMinimo} />
            </Field>
            {!p && controlaEstoque && (
              <Field id="prod-estoque" label="Estoque atual" opcional dica="Se já contou, informe. Fica registrado como contagem.">
                <QuantityInput id="prod-estoque" unidade={unidade} value={estoqueInicial ?? 0} onChange={(v) => setEstoqueInicial(v)} />
              </Field>
            )}
          </div>

          <label className="flex items-center justify-between gap-3 text-sm">
            <span className="flex flex-col">
              <span className="font-medium">Controla estoque</span>
              <span className="text-xs text-muted-foreground">Desligue para serviços ou itens que não se contam.</span>
            </span>
            <Switch checked={controlaEstoque} onCheckedChange={setControlaEstoque} />
          </label>
        </>
      )}

      {p && (
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="flex flex-col">
            <span className="font-medium">Ativo</span>
            <span className="text-xs text-muted-foreground">Inativo some da tela de venda, mas fica no histórico.</span>
          </span>
          <Switch checked={ativo} onCheckedChange={setAtivo} />
        </label>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Voltar</Button>
        <Button type="submit" disabled={salvando}>{p ? "Salvar alterações" : "Cadastrar produto"}</Button>
      </DialogFooter>
    </form>
  );
}
