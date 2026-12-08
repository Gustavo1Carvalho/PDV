import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Situacao } from "./situacao";

/** Situação de cobrança da loja (faixa de aviso e bloqueio). Uma consulta por requisição. */
export const getSituacao = cache(async (lojaId: string): Promise<Situacao> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("situacao_loja", { p_loja: lojaId });
  // Sem conseguir ler, não trava a loja: o banco continua recusando gravar se estiver bloqueada.
  if (error || !data) return { status: "sem_cobranca", operante: true };
  return data as unknown as Situacao;
});

export type StatusMensalidade = "aberta" | "paga" | "cancelada";

export type Mensalidade = {
  id: string;
  vencimento: string;
  ciclo: "mensal" | "anual";
  plano: string;
  valor_bruto: number;
  desconto: number;
  valor: number;
  status: StatusMensalidade;
  paga_em: string | null;
  forma: string | null;
  link_pagamento?: string | null;
  comprovante_url?: string | null;
  /** pago pelo Asaas (e não registrado à mão) */
  paga_pelo_asaas?: boolean;
  /** quanto entrou de fato (com multa e juros, se houver) */
  valor_pago?: number | null;
  observacao?: string | null;
};

export type MinhaAssinatura = {
  situacao: Situacao;
  whatsapp: string | null;
  assinatura: {
    plano: string;
    descricao: string | null;
    ciclo: "mensal" | "anual";
    valor: number;
    desconto: number;
    desconto_meses: number | null;
    dia_vencimento: number;
    max_caixas: number | null;
    max_usuarios: number | null;
    plano_proximo: { nome: string; valor: number; ciclo: "mensal" | "anual" } | null;
  } | null;
  mensalidades: Mensalidade[];
};

/** "Minha assinatura": plano, situação e mensalidades (dono e gerente). */
export async function getMinhaAssinatura(lojaId: string): Promise<MinhaAssinatura> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("minha_assinatura", { p_loja: lojaId });
  if (error || !data) throw new Error(`Não foi possível carregar a assinatura: ${error?.message}`);
  return data as unknown as MinhaAssinatura;
}

/** WhatsApp comercial do Balcão PDV (configurado no painel do administrador); funciona sem login. */
export async function getContatoComercial(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("contato_comercial");
  return typeof data === "string" && data ? data : null;
}
