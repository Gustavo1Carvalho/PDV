import type { Metadata } from "next";
import { Suspense } from "react";
import { LockIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { AbrirCaixaForm } from "@/features/caixa/components/abrir-caixa-form";
import { AvisoCaixaAntigo } from "@/features/caixa/components/aviso-caixa-antigo";
import { getCaixaAberto, getSugestaoFundo } from "@/features/caixa/queries";
import { VenderTela } from "@/features/venda/components/vender-tela";
import { getCatalogoVenda } from "@/features/venda/queries";
import { exigirLoja } from "@/lib/auth";
import { SEGMENTO_INFO } from "@/lib/segmentos";

export const metadata: Metadata = { title: "Vender" };

export default function VenderPage() {
  return (
    <div className="mx-auto max-w-7xl">
      <Suspense fallback={<VenderCarregando />}>
        <Venda />
      </Suspense>
    </div>
  );
}

async function Venda() {
  const { loja, usuario } = await exigirLoja();
  const caixa = await getCaixaAberto(loja.id, usuario.id);

  // Só vende com caixa aberto: abre aqui mesmo, sem trocar de tela.
  if (!caixa) {
    const sugestao = await getSugestaoFundo(loja.id);
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-6 py-10 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-muted">
          <LockIcon className="size-6 text-muted-foreground" />
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Caixa fechado</h1>
          <p className="text-sm text-muted-foreground">Abra o seu caixa com o fundo de troco para começar a vender.</p>
        </div>
        <div className="w-full rounded-2xl border bg-card p-6 text-left shadow-card">
          <AbrirCaixaForm sugestao={sugestao} />
        </div>
      </div>
    );
  }

  const catalogo = await getCatalogoVenda(loja.id);
  return (
    <>
      {caixa.diaAnterior && (
        <div className="mb-4">
          <AvisoCaixaAntigo abertoEm={caixa.aberto_em} />
        </div>
      )}
      <VenderTela
        config={{
          lojaId: loja.id,
          segmento: loja.segmento,
          papel: loja.papel,
          vendaSemEstoque: catalogo.vendaSemEstoque,
          descontoMaxOperador: catalogo.descontoMaxOperador,
          rotuloFuncionario: SEGMENTO_INFO[loja.segmento].operadorLabel,
          balanca: catalogo.balanca,
        }}
        catalogo={catalogo}
      />
    </>
  );
}

function VenderCarregando() {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-12 w-full rounded-lg" />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      </div>
      <Skeleton className="h-[28rem] rounded-2xl" />
    </div>
  );
}
