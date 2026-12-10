import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRightIcon, PlusIcon, PrinterIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MonthComparison } from "@/components/charts/month-comparison";
import { RevenueByDay } from "@/components/charts/revenue-by-day";
import { Delta } from "@/components/shared/delta";
import { EmptyState } from "@/components/shared/empty-state";
import { Kbd } from "@/components/shared/kbd";
import { Logo } from "@/components/shared/logo";
import { Money } from "@/components/shared/money";
import { StatCard } from "@/components/shared/stat-card";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { formatBRL } from "@/lib/money";
import { formatInteiro, formatPercent } from "@/lib/format";
import { CancelDialogDemo, FormDemo, SkeletonDemo, ToastDemo } from "./_components/demos";
import { MiniPdv } from "./_components/mini-pdv";
import { ACUMULADO, NOVEMBRO, RESUMO } from "./_data";

export const metadata: Metadata = { title: "Sistema de design" };

const SECOES = [
  ["cores", "Cores"],
  ["tipografia", "Tipografia"],
  ["botoes", "Botões"],
  ["formularios", "Formulários"],
  ["dinheiro", "Dinheiro"],
  ["indicadores", "Indicadores"],
  ["graficos", "Gráficos"],
  ["venda", "Tela de venda"],
  ["tabela", "Tabela"],
  ["estados", "Estados"],
] as const;

type Swatch = { token: string; nome: string; uso: string; claro: string; escuro: string };

const CORES: { grupo: string; regra: string; itens: Swatch[] }[] = [
  {
    grupo: "Marca",
    regra: "Com moderação: botão principal, item selecionado, foco e destaques. Nunca indica algo ruim.",
    itens: [
      { token: "--primary", nome: "Primária", uso: "Botões principais (texto branco, AA)", claro: "#CF4A0B", escuro: "#FF7A3D" },
      { token: "--brand", nome: "Brasa", uso: "Seleção, foco, série principal", claro: "#E5550F", escuro: "#FF7A3D" },
      { token: "--brand-soft", nome: "Brasa suave", uso: "Fundo do item selecionado", claro: "#FFF1E8", escuro: "#34190B" },
    ],
  },
  {
    grupo: "Dinheiro",
    regra: "Verde só para dinheiro entrando. Carmim frio para saídas, quedas e negativos, sempre com − ou ▼.",
    itens: [
      { token: "--positive", nome: "Entrada", uso: "+ vendas, suprimentos, recebimentos", claro: "#15803D", escuro: "#4ADE80" },
      { token: "--negative", nome: "Saída", uso: "− sangrias, quedas, cancelamentos", claro: "#BE123C", escuro: "#FB7185" },
      { token: "--warning", nome: "Atenção", uso: "Estoque baixo, tanque baixo", claro: "#8A6A00", escuro: "#E9C94A" },
    ],
  },
  {
    grupo: "Neutros",
    regra: "Fundos, cartões, bordas e textos. Tons de pedra levemente quentes.",
    itens: [
      { token: "--background", nome: "Fundo", uso: "Fundo da aplicação", claro: "#FBFAF9", escuro: "#0F0D0C" },
      { token: "--card", nome: "Cartão", uso: "Superfícies elevadas", claro: "#FFFFFF", escuro: "#171412" },
      { token: "--muted", nome: "Apagado", uso: "Áreas secundárias, hover", claro: "#F4F2EF", escuro: "#1F1B18" },
      { token: "--border", nome: "Borda", uso: "Bordas finas de 1px", claro: "#E8E4DF", escuro: "#2B2622" },
      { token: "--muted-foreground", nome: "Texto secundário", uso: "Rótulos e legendas", claro: "#716B64", escuro: "#9A948D" },
      { token: "--foreground", nome: "Texto", uso: "Texto principal", claro: "#1A1714", escuro: "#F1EEEA" },
    ],
  },
  {
    grupo: "Gráficos",
    regra: "Marca só na série principal; as demais em neutros.",
    itens: [
      { token: "--chart-1", nome: "Série principal", uso: "Mês atual, faturamento", claro: "#E5550F", escuro: "#FF7A3D" },
      { token: "--chart-2", nome: "Comparação", uso: "Mês anterior", claro: "#A8A29E", escuro: "#78716C" },
      { token: "--chart-3", nome: "Neutro 3", uso: "Outras séries", claro: "#78716C", escuro: "#A8A29E" },
      { token: "--chart-5", nome: "Referência", uso: "Linha de média", claro: "#57534E", escuro: "#D6D3D1" },
    ],
  },
];

const VENDAS = [
  { n: 1024, hora: "18:42", operador: "Ana", pagamento: "Pix", status: "ok", total: 12740 },
  { n: 1023, hora: "18:37", operador: "Ana", pagamento: "Dinheiro", status: "ok", total: 4590 },
  { n: 1022, hora: "18:20", operador: "João", pagamento: "A prazo", status: "prazo", total: 23980 },
  { n: 1021, hora: "18:02", operador: "João", pagamento: "Crédito", status: "cancelada", total: 8990 },
  { n: 1020, hora: "17:55", operador: "Marcos", pagamento: "Débito", status: "ok", total: 31250 },
] as const;

function Secao({ id, titulo, descricao, children }: { id: string; titulo: string; descricao?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold tracking-tight">{titulo}</h2>
        {descricao && <p className="max-w-2xl text-sm text-pretty text-muted-foreground">{descricao}</p>}
      </div>
      {children}
    </section>
  );
}

function Painel({ titulo, children, className }: { titulo?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card ${className ?? ""}`}>
      {titulo && <h3 className="text-sm font-medium text-muted-foreground">{titulo}</h3>}
      {children}
    </div>
  );
}

export default function DesignPage() {
  // Só no computador de quem programa (npm run dev): no site publicado não existe.
  if (process.env.NODE_ENV === "production") notFound();
  const ticket = Math.round(RESUMO.faturamento / RESUMO.vendas);
  const ticketAnterior = Math.round(RESUMO.faturamentoAnterior / RESUMO.vendasAnterior);
  const margemAtual = RESUMO.lucro / RESUMO.faturamento;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Logo />
          <Badge variant="secondary" className="hidden sm:inline-flex">Sistema de design · v1</Badge>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Button asChild variant="outline" size="sm">
              <Link href="/painel">
                Ver o app <ArrowRightIcon />
              </Link>
            </Button>
          </div>
        </div>
        <nav aria-label="Seções" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 sm:px-6">
          {SECOES.map(([id, nome]) => (
            <a
              key={id}
              href={`#${id}`}
              className="shrink-0 rounded-md px-2.5 py-1 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {nome}
            </a>
          ))}
        </nav>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-16 px-4 py-10 sm:px-6">
        <div className="flex max-w-3xl flex-col gap-3">
          <p className="text-sm font-medium text-brand">Balcão PDV</p>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Componentes e cores</h1>
          <p className="text-lg text-pretty text-muted-foreground">
            Paleta Brasa, fonte Geist e números tabulares. Todos os blocos abaixo são componentes reais do app, nos modos claro e escuro.
            Os números são dados de exemplo.
          </p>
        </div>

        <Secao id="cores" titulo="Cores">
          <div className="grid gap-4 lg:grid-cols-2">
            {CORES.map((g) => (
              <Painel key={g.grupo}>
                <div className="flex flex-col gap-1">
                  <h3 className="font-medium">{g.grupo}</h3>
                  <p className="text-sm text-muted-foreground">{g.regra}</p>
                </div>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {g.itens.map((c) => (
                    <li key={c.token} className="flex flex-col gap-2">
                      <span className="h-14 rounded-lg border" style={{ background: `var(${c.token})` }} />
                      <span className="flex flex-col">
                        <span className="text-sm font-medium">{c.nome}</span>
                        <span className="text-xs text-muted-foreground">{c.uso}</span>
                        <code className="mt-1 font-mono text-[11px] text-muted-foreground">
                          {c.claro} · {c.escuro}
                        </code>
                      </span>
                    </li>
                  ))}
                </ul>
              </Painel>
            ))}
          </div>
        </Secao>

        <Secao id="tipografia" titulo="Tipografia" descricao="Geist para tudo; Geist Mono para códigos e atalhos. Números sempre com algarismos tabulares para alinhar em colunas.">
          <Painel>
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Total da venda · 60px semibold</span>
                <span className="num text-6xl leading-none font-semibold tracking-tighter">{formatBRL(12740)}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Título de página · 30px</span>
                <span className="text-3xl font-semibold tracking-tight">
                  Novembro: {formatBRL(RESUMO.faturamento, { semCentavos: true })} em {formatInteiro(RESUMO.vendas)} vendas
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Seção · 20px</span>
                <span className="text-xl font-semibold tracking-tight">Produtos para repor</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Texto · 14px</span>
                <p className="max-w-prose text-sm">
                  O fechamento compara o valor contado com o esperado: fundo de troco, vendas em dinheiro, suprimentos e recebimentos, menos as sangrias.
                </p>
              </div>
              <div className="grid max-w-sm grid-cols-2 gap-x-6 gap-y-1 text-sm">
                <span className="text-xs text-muted-foreground">Tabular</span>
                <span className="text-xs text-muted-foreground">Proporcional</span>
                <span className="num">R$ 1.111,11<br />R$ 8.808,80</span>
                <span style={{ fontVariantNumeric: "proportional-nums" }}>R$ 1.111,11<br />R$ 8.808,80</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                Atalhos: <Kbd>F2</Kbd> busca · <Kbd>F4</Kbd> finalizar · <Kbd>Esc</Kbd> cancelar
              </div>
            </div>
          </Painel>
        </Secao>

        <Secao id="botoes" titulo="Botões" descricao="No tablet e no celular, todo botão tem no mínimo 44px de altura. Laranja só na ação principal da tela.">
          <Painel>
            <div className="flex flex-wrap items-center gap-3">
              <Button>Salvar produto</Button>
              <Button variant="outline">Exportar CSV</Button>
              <Button variant="secondary">Filtrar</Button>
              <Button variant="ghost">Cancelar</Button>
              <Button variant="destructive">Excluir</Button>
              <Button variant="link">Ver detalhes</Button>
              <Button disabled>Indisponível</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm">Pequeno</Button>
              <Button>Padrão</Button>
              <Button size="lg">
                <PlusIcon /> Grande
              </Button>
              <Button size="xl">
                Finalizar venda <Kbd>F4</Kbd>
              </Button>
              <Button size="icon" variant="outline" aria-label="Imprimir">
                <PrinterIcon />
              </Button>
            </div>
          </Painel>
        </Secao>

        <Secao id="formularios" titulo="Formulários" descricao="Campo de dinheiro no estilo calculadora: digite 1 8 4 9 e aparece R$ 18,49. Quantidades em kg e litros usam digitação normal (1,5). A margem é calculada na hora.">
          <Painel className="max-w-2xl">
            <FormDemo />
          </Painel>
        </Secao>

        <Secao id="dinheiro" titulo="Dinheiro e variações" descricao="Sinal sempre visível. Verde só para entrada; carmim para saída, sempre com − ou ▼.">
          <div className="grid gap-4 md:grid-cols-2">
            <Painel titulo="Movimentações do caixa">
              <ul className="flex flex-col divide-y text-sm">
                {[
                  ["Abertura · fundo de troco", 20000, false],
                  ["Suprimento · 14:02", 5000, true],
                  ["Recebimento de fiado · Dona Maria", 8750, true],
                  ["Sangria · 15:40", -20000, true],
                  ["Sangria · 18:10", -15000, true],
                ].map(([label, v, flow]) => (
                  <li key={label as string} className="flex items-center justify-between gap-3 py-2.5">
                    <span>{label}</span>
                    <Money value={v as number} flow={flow as boolean} className="font-medium" />
                  </li>
                ))}
              </ul>
            </Painel>
            <Painel titulo="Comparações e selos">
              <div className="flex flex-wrap items-center gap-2">
                <Delta atual={112} anterior={100} />
                <Delta atual={95} anterior={100} />
                <Delta atual={100} anterior={100} />
                <Delta atual={8} anterior={5} invertido />
              </div>
              <p className="text-xs text-muted-foreground">
                O último é &quot;cancelamentos&quot;: subir é ruim, então aparece em carmim mesmo com ▲.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="brand">Selecionado</Badge>
                <Badge variant="positive">Pago</Badge>
                <Badge variant="negative">Cancelada</Badge>
                <Badge variant="warning">Estoque baixo</Badge>
                <Badge variant="secondary">Rascunho</Badge>
                <Badge variant="outline">Operador</Badge>
              </div>
            </Painel>
          </div>
        </Secao>

        <Secao id="indicadores" titulo="Indicadores" descricao="Cartões do relatório mensal. Cada número vem com a comparação com o mesmo período do mês anterior.">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard
              label="Faturamento"
              value={formatBRL(RESUMO.faturamento)}
              delta={<Delta atual={RESUMO.faturamento} anterior={RESUMO.faturamentoAnterior} />}
              hint="vs. 1–29 out."
            />
            <StatCard
              label="Vendas"
              value={formatInteiro(RESUMO.vendas)}
              delta={<Delta atual={RESUMO.vendas} anterior={RESUMO.vendasAnterior} />}
            />
            <StatCard label="Ticket médio" value={formatBRL(ticket)} delta={<Delta atual={ticket} anterior={ticketAnterior} />} />
            <StatCard
              label="Lucro bruto"
              value={formatBRL(RESUMO.lucro)}
              delta={<Delta atual={RESUMO.lucro} anterior={RESUMO.lucroAnterior} />}
              hint={`margem ${formatPercent(margemAtual)}`}
            />
            <StatCard
              label="Projeção do mês"
              value={formatBRL(RESUMO.projecao)}
              hint="no ritmo atual"
              className="col-span-2 border-dashed lg:col-span-1"
            />
          </div>
        </Secao>

        <Secao id="graficos" titulo="Gráficos" descricao="Laranja só na série principal. Média, mês anterior e demais séries em tons neutros.">
          <div className="grid gap-4 lg:grid-cols-2">
            <Painel titulo="Faturamento por dia · novembro">
              <RevenueByDay data={NOVEMBRO} mes="novembro" />
            </Painel>
            <Painel titulo="Faturamento acumulado">
              <MonthComparison data={ACUMULADO} labels={{ atual: "Novembro", anterior: "Outubro" }} />
            </Painel>
          </div>
        </Secao>

        <Secao
          id="venda"
          titulo="Tela de venda"
          descricao="Protótipo interativo. Toque nos produtos, troque UN/CX na distribuidora, escolha um combustível e venda por valor ou litros. Atalhos: F2, F4 e Esc."
        >
          <MiniPdv />
        </Secao>

        <Secao id="tabela" titulo="Tabela" descricao="Histórico de vendas. A venda cancelada continua na lista, riscada e com selo.">
          <Painel className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Nº</TableHead>
                    <TableHead>Hora</TableHead>
                    <TableHead>Operador</TableHead>
                    <TableHead>Pagamento</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead className="pr-5 text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {VENDAS.map((v) => (
                    <TableRow key={v.n}>
                      <TableCell className="num pl-5 font-medium">{formatInteiro(v.n)}</TableCell>
                      <TableCell className="num text-muted-foreground">{v.hora}</TableCell>
                      <TableCell>{v.operador}</TableCell>
                      <TableCell>{v.pagamento}</TableCell>
                      <TableCell>
                        {v.status === "cancelada" ? (
                          <Badge variant="negative">Cancelada</Badge>
                        ) : v.status === "prazo" ? (
                          <Badge variant="warning">A receber</Badge>
                        ) : (
                          <Badge variant="secondary">Concluída</Badge>
                        )}
                      </TableCell>
                      <TableCell className="pr-5 text-right">
                        <Money
                          value={v.total}
                          className={v.status === "cancelada" ? "text-muted-foreground line-through" : "font-medium"}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Painel>
        </Secao>

        <Secao id="estados" titulo="Estados" descricao="Carregamento com skeleton, telas vazias com ilustração e mensagens de confirmação.">
          <div className="grid gap-4 lg:grid-cols-2">
            <Painel titulo="Carregando">
              <SkeletonDemo />
            </Painel>
            <Painel titulo="Avisos e confirmação">
              <ToastDemo />
              <div>
                <CancelDialogDemo />
              </div>
            </Painel>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Painel>
              <EmptyState illustration="carrinho" title="Carrinho vazio" description="Toque em um produto ou leia um código de barras." className="py-4" />
            </Painel>
            <Painel>
              <EmptyState illustration="cupom" title="Nenhuma venda hoje" description="Assim que a primeira venda sair, ela aparece aqui." className="py-4" />
            </Painel>
            <Painel>
              <EmptyState
                illustration="caixa"
                title="Nenhum produto ainda"
                description="Cadastre o primeiro ou importe uma planilha CSV."
                action={<Button size="sm"><PlusIcon /> Novo produto</Button>}
                className="py-4"
              />
            </Painel>
            <Painel>
              <EmptyState illustration="busca" title="Nada encontrado" description="Tente outro nome ou limpe os filtros." className="py-4" />
            </Painel>
          </div>
        </Secao>
      </main>
    </div>
  );
}
