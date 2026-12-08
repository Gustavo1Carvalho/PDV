import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { CarregandoAdmin } from "@/features/admin/components/carregando";
import { ListaPlanos } from "@/features/admin/components/planos";
import { getPlanosAdmin } from "@/features/admin/queries";
import { formatDataHora } from "@/lib/format";
import { formatBRL } from "@/lib/money";

export const metadata: Metadata = { title: "Planos" };

type Retrato = { valor_mensal_centavos?: number; valor_anual_centavos?: number | null; ativo?: boolean; nome?: string };

/** O que mudou num plano, em palavras. */
function mudancas(d: Record<string, unknown>): string | null {
  const antes = d.antes as Retrato | null;
  const depois = d.depois as Retrato | null;
  if (!antes || !depois) return null;
  const partes: string[] = [];
  if (antes.nome !== depois.nome) partes.push(`nome: ${antes.nome} → ${depois.nome}`);
  if (antes.valor_mensal_centavos !== depois.valor_mensal_centavos)
    partes.push(`mensal: ${formatBRL(antes.valor_mensal_centavos ?? 0)} → ${formatBRL(depois.valor_mensal_centavos ?? 0)}`);
  if (antes.valor_anual_centavos !== depois.valor_anual_centavos)
    partes.push(`anual: ${antes.valor_anual_centavos ? formatBRL(antes.valor_anual_centavos) : "—"} → ${depois.valor_anual_centavos ? formatBRL(depois.valor_anual_centavos) : "—"}`);
  if (antes.ativo !== depois.ativo) partes.push(depois.ativo ? "reativado" : "desativado");
  if (d.aplicado_as_lojas) partes.push(`aplicado a ${d.lojas_reajustadas} ${d.lojas_reajustadas === 1 ? "loja" : "lojas"}`);
  return partes.length ? partes.join(" · ") : "limites, segmentos ou descrição";
}

export default function PlanosPage() {
  return (
    <Suspense fallback={<CarregandoAdmin />}>
      <Planos />
    </Suspense>
  );
}

async function Planos() {
  const { planos, historico } = await getPlanosAdmin();
  return (
    <>
      <PageHeader title="Planos" description="Valor, para quais lojas vale e os limites de cada plano. O banco garante os limites, não só a tela." className="mb-0" />
      <ListaPlanos planos={planos} />
      <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card">
        <h2 className="text-sm font-medium">Histórico dos planos</h2>
        {!historico.length ? (
          <p className="py-2 text-sm text-muted-foreground">Nenhuma mudança ainda.</p>
        ) : (
          <ol className="flex flex-col divide-y text-sm" aria-label="Histórico dos planos">
            {historico.map((h, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2.5">
                <span className="flex min-w-0 flex-col">
                  <span>
                    <span className="font-medium">
                      {h.acao === "plano_criado" ? "Plano criado" : "Plano editado"}: {h.plano}
                    </span>
                    {h.acao === "plano_editado" && <span className="text-muted-foreground"> · {mudancas(h.detalhes)}</span>}
                  </span>
                  {h.observacao && <span className="text-pretty">“{h.observacao}”</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatDataHora(h.em)} · {h.por}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
