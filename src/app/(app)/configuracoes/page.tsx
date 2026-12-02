import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { Funcionarios } from "@/features/funcionarios/components/funcionarios";
import { BalancaConfig } from "@/features/produtos/components/balanca-config";
import { ImpressoraConfig } from "@/features/venda/components/impressora-config";
import { exigirLoja, temPapel } from "@/lib/auth";
import { SEGMENTO_INFO } from "@/lib/segmentos";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Configurações" };

export default function ConfiguracoesPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8">
      <PageHeader title="Configurações" description="Impressora, equipe e balança. Dados da loja, permissões e convites chegam na etapa 3D." className="mb-0" />

      <Secao titulo="Impressora deste caixa" descricao="Vale só para este computador ou tablet. Cada caixa pode ter a sua.">
        <ImpressoraConfig />
      </Secao>

      <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}>
        <Equipe />
      </Suspense>

      <Suspense fallback={null}>
        <Balanca />
      </Suspense>
    </div>
  );
}

async function Equipe() {
  const { loja } = await exigirLoja();
  const supabase = await createClient();
  const { data } = await supabase.from("funcionarios").select("id, nome, funcao, ativo").eq("loja_id", loja.id).order("ativo", { ascending: false }).order("nome");
  const rotulo = SEGMENTO_INFO[loja.segmento].operadorLabel;
  return (
    <Secao
      titulo={loja.segmento === "posto" ? "Frentistas" : "Vendedores e entregadores"}
      descricao={`Aparecem na tela de venda para escolher o ${rotulo.toLowerCase()} e no acerto do fechamento do caixa.`}
    >
      <Funcionarios
        lista={data ?? []}
        podeEditar={temPapel(loja.papel, "gerente")}
        funcaoPadrao={loja.segmento === "posto" ? "frentista" : "vendedor"}
      />
    </Secao>
  );
}

async function Balanca() {
  const { loja } = await exigirLoja();
  if (loja.segmento !== "comercio") return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("lojas")
    .select("balanca_prefixo, balanca_digitos_codigo, balanca_tipo, balanca_digitos_valor")
    .eq("id", loja.id)
    .single();
  if (!data) return null;
  return (
    <Secao
      titulo="Etiqueta da balança"
      descricao="Para produtos pesados na balança com etiqueta (Toledo, Filizola…). Cadastre o código de balança no produto, em Produtos."
    >
      <BalancaConfig
        inicial={{
          prefixo: data.balanca_prefixo,
          digitosCodigo: data.balanca_digitos_codigo,
          tipo: data.balanca_tipo as "preco" | "peso",
          digitosValor: data.balanca_digitos_valor,
        }}
        podeEditar={loja.papel === "dono"}
      />
    </Secao>
  );
}

function Secao({ titulo, descricao, children }: { titulo: string; descricao: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">{titulo}</h2>
        <p className="text-sm text-muted-foreground">{descricao}</p>
      </div>
      {children}
    </section>
  );
}
