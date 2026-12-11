import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { Equipe as EquipeLista } from "@/features/equipe/components/equipe";
import { Permissoes } from "@/features/equipe/components/permissoes";
import { listarConvites, listarEquipe } from "@/features/equipe/queries";
import { Funcionarios } from "@/features/funcionarios/components/funcionarios";
import { ConfigLoja } from "@/features/lojas/components/config-loja";
import { BalancaConfig } from "@/features/produtos/components/balanca-config";
import { ImpressoraConfig } from "@/features/venda/components/impressora-config";
import { exigirLoja, temPapel } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Configurações" };

export default function ConfiguracoesPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8">
      <PageHeader title="Configurações" description="Loja, equipe e permissões, impressora e balança." className="mb-0" />

      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <Loja />
      </Suspense>

      <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}>
        <AcessoEquipe />
      </Suspense>

      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <TabelaPermissoes />
      </Suspense>

      <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}>
        <Equipe />
      </Suspense>

      <Secao titulo="Impressora deste caixa" descricao="Vale só para este computador ou tablet. Cada caixa pode ter a sua.">
        <ImpressoraConfig />
      </Secao>

      <Suspense fallback={null}>
        <Balanca />
      </Suspense>
    </div>
  );
}

async function dadosLoja(lojaId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("lojas").select("nome, cnpj, telefone, desconto_max_operador, venda_sem_estoque, chave_pix").eq("id", lojaId).single();
  return data;
}

async function Loja() {
  const { loja } = await exigirLoja();
  const d = await dadosLoja(loja.id);
  if (!d) return null;
  return (
    <Secao titulo="Loja" descricao="Dados que saem no cupom e as regras de venda.">
      <ConfigLoja
        inicial={{ nome: d.nome, cnpj: d.cnpj, telefone: d.telefone, descontoMax: Number(d.desconto_max_operador), vendaSemEstoque: d.venda_sem_estoque, chavePix: d.chave_pix }}
        podeEditar={loja.papel === "dono"}
      />
    </Secao>
  );
}

/** Quem entra no sistema (com login): gerente e dono veem; só o dono altera e convida. */
async function AcessoEquipe() {
  const { loja } = await exigirLoja();
  if (!temPapel(loja.papel, "gerente")) return null;
  const dono = loja.papel === "dono";
  const [membros, convites] = await Promise.all([listarEquipe(loja.id), dono ? listarConvites(loja.id) : Promise.resolve([])]);
  return (
    <Secao
      id="equipe"
      titulo="Equipe com acesso ao sistema"
      descricao={dono ? "Convide pelo WhatsApp, escolha o papel de cada um e tire o acesso de quem saiu." : "Quem entra no sistema. Só o dono convida e muda os papéis."}
    >
      <EquipeLista membros={membros} convites={convites} dono={dono} />
    </Secao>
  );
}

async function TabelaPermissoes() {
  const { loja } = await exigirLoja();
  const d = await dadosLoja(loja.id);
  return (
    <Secao titulo="O que cada papel pode fazer" descricao="Quem garante é o sistema: mesmo que alguém tente por fora da tela, não consegue.">
      <Permissoes descontoMaxOperador={Number(d?.desconto_max_operador ?? 0.05)} meuPapel={loja.papel} />
    </Secao>
  );
}

async function Equipe() {
  const { loja } = await exigirLoja();
  const supabase = await createClient();
  const { data } = await supabase.from("funcionarios").select("id, nome, funcao, ativo").eq("loja_id", loja.id).order("ativo", { ascending: false }).order("nome");
  return (
    <Secao
      titulo="Nomes para a tela de venda (sem acesso ao sistema)"
      descricao="Quem só precisa aparecer na venda. Para dar acesso ao sistema, use Equipe."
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

function Secao({ id, titulo, descricao, children }: { id?: string; titulo: string; descricao: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex min-w-0 scroll-mt-20 flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">{titulo}</h2>
        <p className="text-sm text-muted-foreground">{descricao}</p>
      </div>
      {children}
    </section>
  );
}
