"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CircleCheckIcon, DownloadIcon, FileUpIcon, TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FormAlert } from "@/components/shared/form";
import { formatInteiro } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";
import { importarProdutos } from "../actions";
import { lerPlanilha, modeloPlanilha, type Planilha } from "../importacao";

type Segmento = "comercio" | "posto" | "distribuidora";

const semErros = ({ linha, nome, categoria, codigo_barras, unidade, preco_centavos, custo_centavos, estoque, estoque_minimo, unidades_caixa, preco_caixa_centavos, codigo_balanca }: Planilha["linhas"][number]) => ({
  linha, nome, categoria, codigo_barras, unidade, preco_centavos, custo_centavos, estoque, estoque_minimo, unidades_caixa, preco_caixa_centavos, codigo_balanca,
});

/** Excel em português costuma salvar CSV em Windows-1252: tenta UTF-8 primeiro. */
async function lerArquivo(f: File): Promise<string> {
  const bytes = await f.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function ImportarPlanilha({
  segmento,
  digitosBalanca,
  existentes,
}: {
  segmento: Segmento;
  digitosBalanca: number;
  existentes: { nome: string; codigos: string[] }[];
}) {
  const [arquivo, setArquivo] = useState<string | null>(null);
  const [planilha, setPlanilha] = useState<Planilha | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ criados: number; atualizados: number; contados: number } | null>(null);
  const [enviando, startEnvio] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const porCodigo = useMemo(() => new Set(existentes.flatMap((e) => e.codigos)), [existentes]);
  const porNome = useMemo(() => new Set(existentes.map((e) => e.nome.toLocaleLowerCase("pt-BR"))), [existentes]);
  const atualiza = (l: Planilha["linhas"][number]) => (l.codigo_barras && porCodigo.has(l.codigo_barras)) || porNome.has(l.nome.toLocaleLowerCase("pt-BR"));

  const linhas = planilha?.linhas ?? [];
  const comErro = linhas.filter((l) => l.erros.length);
  const comAviso = linhas.filter((l) => !l.erros.length && l.avisos.length);
  const novos = linhas.filter((l) => !l.erros.length && !atualiza(l)).length;
  const atualizados = linhas.length - comErro.length - novos;

  function baixarModelo() {
    const blob = new Blob([modeloPlanilha(segmento)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "modelo-produtos-balcao.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function escolher(f: File | undefined) {
    setErro(null);
    setResultado(null);
    if (!f) return;
    if (!/\.(csv|txt)$/i.test(f.name)) {
      setPlanilha(null);
      setArquivo(null);
      setErro("Use um arquivo .csv. No Excel: Arquivo → Salvar como → “CSV (separado por ponto e vírgula)”.");
      return;
    }
    setArquivo(f.name);
    setPlanilha(lerPlanilha(await lerArquivo(f), digitosBalanca));
  }

  function importar() {
    if (!planilha || comErro.length) return;
    setErro(null);
    startEnvio(async () => {
      const r = await importarProdutos(planilha.linhas.map(semErros));
      if (!r.ok) return setErro(r.erro);
      setResultado(r.dados);
      setPlanilha(null);
      setArquivo(null);
      if (input.current) input.current.value = "";
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <ol className="grid gap-3 md:grid-cols-2">
        <li className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card">
          <span className="flex items-center gap-2 font-medium">
            <span className="num grid size-7 place-items-center rounded-full bg-muted text-xs font-semibold">1</span> Preencha o modelo
          </span>
          <p className="text-sm text-muted-foreground">
            Uma linha por produto. Obrigatórios: <strong>nome</strong> e <strong>preco</strong>. Os outros campos são opcionais. O que ficar vazio não
            apaga o que já está cadastrado. A coluna <strong>estoque</strong> vale como contagem.
          </p>
          <Button variant="outline" className="self-start" onClick={baixarModelo}>
            <DownloadIcon /> Baixar modelo de planilha
          </Button>
        </li>
        <li className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card">
          <span className="flex items-center gap-2 font-medium">
            <span className="num grid size-7 place-items-center rounded-full bg-muted text-xs font-semibold">2</span> Envie o arquivo .csv
          </span>
          <p className="text-sm text-muted-foreground">No Excel: Arquivo → Salvar como → “CSV (separado por ponto e vírgula)”. Você confere tudo antes de importar.</p>
          <label className="flex cursor-pointer items-center gap-2 self-start rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:border-foreground/30 focus-within:ring-3 focus-within:ring-ring/40">
            <FileUpIcon className="size-4" /> {arquivo ?? "Escolher arquivo"}
            <input ref={input} type="file" accept=".csv,text/csv,.txt" className="sr-only" onChange={(e) => escolher(e.target.files?.[0])} aria-label="Arquivo da planilha" />
          </label>
        </li>
      </ol>

      <FormAlert>{erro ?? planilha?.erroGeral}</FormAlert>

      {resultado && (
        <div className="flex items-start gap-3 rounded-2xl border bg-card p-4 shadow-card" role="status">
          <CircleCheckIcon className="mt-0.5 size-5 shrink-0 text-positive" />
          <div className="flex flex-col gap-1">
            <p className="font-medium">Planilha importada.</p>
            <p className="text-sm text-muted-foreground">
              {formatInteiro(resultado.criados)} {resultado.criados === 1 ? "produto novo" : "produtos novos"}, {formatInteiro(resultado.atualizados)}{" "}
              {resultado.atualizados === 1 ? "atualizado" : "atualizados"} e {formatInteiro(resultado.contados)} com estoque contado.
            </p>
            <Link href="/produtos" className="text-sm font-medium underline underline-offset-4">Ver produtos</Link>
          </div>
        </div>
      )}

      {planilha && !planilha.erroGeral && (
        <section className="flex flex-col gap-3" aria-label="Conferência da planilha">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              <span className="num font-medium">{formatInteiro(linhas.length)}</span> {linhas.length === 1 ? "linha" : "linhas"} · {formatInteiro(novos)}{" "}
              {novos === 1 ? "novo" : "novos"} · {formatInteiro(atualizados)} {atualizados === 1 ? "atualiza um produto existente" : "atualizam produtos existentes"}
              {comErro.length > 0 && (
                <span className="text-negative">
                  {" "}· <TriangleAlertIcon className="inline size-3.5 align-[-2px]" /> {formatInteiro(comErro.length)} com erro
                </span>
              )}
              {comAviso.length > 0 && <span className="text-warning"> · {formatInteiro(comAviso.length)} com código para conferir</span>}
            </p>
            <Button onClick={importar} disabled={enviando || comErro.length > 0 || !linhas.length}>
              {comErro.length ? "Corrija os erros para importar" : `Importar ${formatInteiro(linhas.length)} produtos`}
            </Button>
          </div>
          {planilha.colunasIgnoradas.length > 0 && (
            <p className="text-xs text-muted-foreground">Colunas ignoradas: {planilha.colunasIgnoradas.join(", ")}.</p>
          )}
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="max-h-[60vh] overflow-auto">
              <Table>
                <TableHeader className="sticky top-0 bg-card">
                  <TableRow>
                    <TableHead className="pl-5">Linha</TableHead>
                    <TableHead>Produto</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead className="text-right">Preço</TableHead>
                    <TableHead className="text-right">Custo</TableHead>
                    <TableHead className="text-right">Estoque</TableHead>
                    <TableHead className="pr-5">Situação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {/* erros primeiro, depois avisos */}
                  {[...comErro, ...comAviso, ...linhas.filter((l) => !l.erros.length && !l.avisos.length)].map((l) => (
                    <TableRow key={l.linha} className={cn(l.erros.length && "bg-negative-soft/40")}>
                      <TableCell className="num pl-5 text-muted-foreground">{l.linha}</TableCell>
                      <TableCell>
                        <span className="flex flex-col">
                          <span className="font-medium">{l.nome || "—"}</span>
                          <span className="num text-xs text-muted-foreground">
                            {[l.unidade, l.codigo_barras, l.unidades_caixa && `cx ${l.unidades_caixa} · ${formatBRL(l.preco_caixa_centavos ?? 0)}`].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{l.categoria ?? "—"}</TableCell>
                      <TableCell className="num text-right">{formatBRL(l.preco_centavos)}</TableCell>
                      <TableCell className="num text-right text-muted-foreground">{l.custo_centavos === null ? "—" : formatBRL(l.custo_centavos)}</TableCell>
                      <TableCell className="num text-right">{l.estoque === null ? "—" : String(l.estoque).replace(".", ",")}</TableCell>
                      <TableCell className="pr-5">
                        {l.erros.length ? (
                          <ul className="flex flex-col gap-0.5 text-xs text-negative">
                            {l.erros.map((e) => (
                              <li key={e}>{e}</li>
                            ))}
                          </ul>
                        ) : (
                          <span className="flex flex-col items-start gap-1">
                            {atualiza(l) ? <Badge variant="secondary">Atualiza</Badge> : <Badge variant="outline">Novo</Badge>}
                            {l.avisos.map((a) => (
                              <span key={a} className="text-xs text-warning">{a}</span>
                            ))}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
