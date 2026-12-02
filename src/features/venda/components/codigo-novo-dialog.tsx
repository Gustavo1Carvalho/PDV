"use client";

import { useMemo, useState, useTransition } from "react";
import { LinkIcon, PackagePlusIcon, ScanBarcodeIcon, SearchIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyInput } from "@/components/shared/currency-input";
import { Field, FormAlert } from "@/components/shared/form";
import { AVISO_CODIGO_ERRADO, codigoSuspeito } from "@/lib/codigo-barras";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";
import { cadastrarProdutoRapido, vincularCodigo } from "../actions-produto";
import type { Categoria, ProdutoVenda } from "../tipos";

const normalizar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * O leitor leu um código que não está cadastrado. Qualquer papel pode acrescentar
 * o código a um produto existente (nunca troca o código que ele já tem); cadastrar
 * produto rápido é de gerente/dono. O produto entra direto no carrinho.
 * Código EAN/UPC com dígito verificador errado: avisa antes de deixar seguir.
 */
export function CodigoNovoDialog({
  codigo,
  podeCadastrar,
  produtos,
  categorias,
  onPronto,
  onClose,
}: {
  codigo: string | null;
  podeCadastrar: boolean;
  produtos: ProdutoVenda[];
  categorias: Categoria[];
  onPronto: (p: ProdutoVenda) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={codigo !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {codigo !== null && (
          <Conteudo key={codigo} codigo={codigo} podeCadastrar={podeCadastrar} produtos={produtos} categorias={categorias} onPronto={onPronto} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({ codigo, podeCadastrar, produtos, categorias, onPronto, onClose }: Omit<Parameters<typeof CodigoNovoDialog>[0], "codigo"> & { codigo: string }) {
  const suspeito = codigoSuspeito(codigo);
  const [modo, setModo] = useState<"conferir" | "escolher" | "vincular" | "cadastrar">(suspeito ? "conferir" : "escolher");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();

  // Vincular
  const [busca, setBusca] = useState("");
  const candidatos = useMemo(() => {
    const q = normalizar(busca.trim());
    return produtos.filter((p) => !p.combustivel && (!q || normalizar(p.nome).includes(q))).slice(0, 30);
  }, [busca, produtos]);

  // Cadastrar
  const [nome, setNome] = useState("");
  const [preco, setPreco] = useState(0);
  const [unidade, setUnidade] = useState<"UN" | "KG">("UN");
  const [categoriaId, setCategoriaId] = useState<string | null>(null);

  function vincular(p: ProdutoVenda) {
    setErro(null);
    startSalvar(async () => {
      const r = await vincularCodigo(p.id, codigo);
      if (r.ok) onPronto(r.produto);
      else setErro(r.erro);
    });
  }

  function cadastrar() {
    setErro(null);
    startSalvar(async () => {
      const r = await cadastrarProdutoRapido({ codigo, nome, preco, unidade, categoriaId });
      if (r.ok) onPronto(r.produto);
      else setErro(r.erro);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ScanBarcodeIcon className="size-5 text-muted-foreground" /> Código não cadastrado
        </DialogTitle>
        <DialogDescription>
          O código <span className="num font-medium text-foreground">{codigo}</span> não está em nenhum produto da loja.
        </DialogDescription>
      </DialogHeader>
      <FormAlert>{erro}</FormAlert>
      {suspeito && modo !== "conferir" && (
        <p className="flex items-center gap-2 text-xs text-warning">
          <TriangleAlertIcon className="size-3.5 shrink-0" /> {AVISO_CODIGO_ERRADO}
        </p>
      )}

      {modo === "conferir" ? (
        <>
          <div role="alert" className="flex gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm">
            <TriangleAlertIcon className="mt-0.5 size-5 shrink-0 text-warning" />
            <span className="flex flex-col gap-1">
              <span className="font-medium">{AVISO_CODIGO_ERRADO}</span>
              <span className="text-muted-foreground">
                O último dígito não bate com os outros. Isso quase sempre é um número digitado errado. Leia o código de novo com o leitor ou confira na embalagem.
              </span>
            </span>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModo("escolher")}>O código está certo, continuar</Button>
            <Button onClick={onClose} autoFocus>Digitar de novo</Button>
          </DialogFooter>
        </>
      ) : modo === "escolher" ? (
        <>
          <div className={cn("grid gap-3", podeCadastrar && "sm:grid-cols-2")}>
            <Opcao icone={LinkIcon} titulo="Vincular a um produto existente" texto="O produto já está no sistema. O código é acrescentado; os que ele já tem continuam valendo." onClick={() => setModo("vincular")} />
            {podeCadastrar && (
              <Opcao icone={PackagePlusIcon} titulo="Cadastrar produto rápido" texto="Nome, preço e categoria. O resto você completa depois." onClick={() => setModo("cadastrar")} />
            )}
          </div>
          {!podeCadastrar && (
            <p className="text-xs text-muted-foreground">Produto novo, que ainda não existe no sistema, é cadastrado pelo gerente ou pelo dono.</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Agora não</Button>
          </DialogFooter>
        </>
      ) : modo === "vincular" ? (
        <>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto pelo nome" className="pl-9" autoFocus aria-label="Buscar produto para vincular" />
          </div>
          <ul className="flex max-h-72 flex-col overflow-y-auto" aria-busy={salvando}>
            {candidatos.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={salvando}
                  onClick={() => vincular(p)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-muted disabled:opacity-50 pointer-coarse:py-3.5"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{p.nome}</span>
                    {p.codigos.length > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {p.codigos.length === 1 ? `já tem o código ${p.codigos[0]}` : `já tem ${p.codigos.length} códigos`} · este será acrescentado
                      </span>
                    )}
                  </span>
                  <span className="num shrink-0 text-sm text-muted-foreground">{formatBRL(p.preco)}</span>
                </button>
              </li>
            ))}
            {!candidatos.length && <li className="px-3 py-4 text-sm text-muted-foreground">Nenhum produto encontrado.</li>}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModo("escolher")}>Voltar</Button>
          </DialogFooter>
        </>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            cadastrar();
          }}
        >
          <Field id="rapido-nome" label="Nome do produto">
            <Input id="rapido-nome" value={nome} onChange={(e) => setNome(e.target.value)} autoFocus placeholder="Ex.: Biscoito recheado 140 g" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="rapido-preco" label={unidade === "KG" ? "Preço por quilo" : "Preço de venda"}>
              <CurrencyInput id="rapido-preco" value={preco} onChange={setPreco} />
            </Field>
            <Field id="rapido-unidade" label="Vendido por">
              <div role="radiogroup" className="flex h-9 rounded-lg border bg-muted/60 p-0.5 text-sm font-medium pointer-coarse:h-11">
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
          <Field id="rapido-categoria" label="Categoria" opcional>
            <Select value={categoriaId ?? "nenhuma"} onValueChange={(v) => setCategoriaId(v === "nenhuma" ? null : v)}>
              <SelectTrigger id="rapido-categoria" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="nenhuma">Sem categoria</SelectItem>
                {categorias.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <p className="text-xs text-muted-foreground">Código {codigo}. Custo e estoque você completa depois em Produtos.</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setModo("escolher")}>Voltar</Button>
            <Button type="submit" disabled={salvando || nome.trim().length < 2 || preco <= 0}>Cadastrar e adicionar</Button>
          </DialogFooter>
        </form>
      )}
    </div>
  );
}

function Opcao({ icone: Icone, titulo, texto, onClick }: { icone: typeof LinkIcon; titulo: string; texto: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4 text-left transition-colors outline-none hover:border-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/40"
    >
      <Icone className="size-5 text-muted-foreground" />
      <span className="font-medium">{titulo}</span>
      <span className="text-xs text-muted-foreground">{texto}</span>
    </button>
  );
}
