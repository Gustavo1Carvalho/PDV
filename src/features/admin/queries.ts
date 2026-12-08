import "server-only";
import { exigirAdminSaas } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Segmento } from "@/lib/segmentos";
import type { Mensalidade } from "@/features/assinatura/queries";
import type { Situacao } from "@/features/assinatura/situacao";

export type Ciclo = "mensal" | "anual";

export type LojaPainel = {
  id: string;
  nome: string;
  segmento: Segmento;
  demo: boolean;
  criada_em: string;
  plano: string | null;
  ciclo: Ciclo | null;
  /** valor equivalente por mês (anual ÷ 12), com desconto */
  mensal: number | null;
  dono_nome: string | null;
  dono_whatsapp: string | null;
  situacao: Situacao;
  /** próxima cobrança: a aberta mais antiga ou, sem nenhuma aberta, a prevista (ainda não gerada) */
  proxima: { vencimento: string; valor: number; prevista?: boolean } | null;
  recebido_mes: number;
};

export type Painel = {
  lojas: LojaPainel[];
  por_plano: { plano_id: string; nome: string; ativo: boolean; lojas: number; pagantes: number; mensal: number }[];
  recebido_meses: { mes: string; total: number }[];
  config: Config;
};

export type Config = { carencia_dias: number; aviso_dias: number; antecedencia_dias: number; whatsapp_comercial: string | null };

/** Painel do administrador (gera as mensalidades que estiverem na hora). */
export async function getPainel(): Promise<Painel> {
  // Quem não é administrador recebe 404 antes de qualquer consulta.
  await exigirAdminSaas();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_painel");
  if (error || !data) throw new Error(`Não foi possível carregar o painel: ${error?.message}`);
  return data as unknown as Painel;
}

export type HistoricoItem = { id: number; acao: string; detalhes: Record<string, unknown>; observacao: string | null; em: string; por: string };

export type LojaAdmin = {
  loja: { id: string; nome: string; segmento: Segmento; demo: boolean; cnpj: string | null; telefone: string | null; criada_em: string };
  situacao: Situacao;
  assinatura: {
    plano_id: string;
    plano: string;
    ciclo: Ciclo;
    valor: number;
    valor_personalizado: boolean;
    valor_do_plano: number | null;
    desconto: number;
    desconto_meses: number | null;
    plano_proximo: { id: string; nome: string; ciclo: Ciclo; valor: number } | null;
    dia_vencimento: number;
    cortesia_ate: string | null;
    liberada: boolean;
    liberada_ate: string | null;
    bloqueada: boolean;
    max_caixas: number | null;
    max_usuarios: number | null;
    dono: { nome: string; email: string; whatsapp: string; documento: string };
  } | null;
  uso: { caixas_abertos: number; usuarios: number };
  dono_entrou: boolean;
  link_dono: { expira_em: string; criado_em: string } | null;
  mensalidades: Mensalidade[];
  /** alertas do Asaas em aberto desta loja (estorno, pagamento duplicado…) */
  alertas: { id: number; tipo: string; mensagem: string; em: string }[];
  historico: HistoricoItem[];
};

export async function getLojaAdmin(lojaId: string): Promise<LojaAdmin | null> {
  // Quem não é administrador recebe 404 antes de qualquer consulta.
  await exigirAdminSaas();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_loja", { p_loja: lojaId });
  if (error?.message.includes("não encontrada")) return null;
  if (error || !data) throw new Error(`Não foi possível carregar a loja: ${error?.message}`);
  return data as unknown as LojaAdmin;
}

export type Plano = {
  id: string;
  nome: string;
  descricao: string | null;
  valor_mensal: number;
  valor_anual: number | null;
  segmentos: Segmento[];
  max_caixas: number | null;
  max_usuarios: number | null;
  ativo: boolean;
  ordem: number;
  lojas: number;
};

export type PlanosAdmin = {
  planos: Plano[];
  historico: { acao: string; plano: string; detalhes: Record<string, unknown>; observacao: string | null; em: string; por: string }[];
};

export async function getPlanosAdmin(): Promise<PlanosAdmin> {
  // Quem não é administrador recebe 404 antes de qualquer consulta.
  await exigirAdminSaas();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_planos");
  if (error || !data) throw new Error(`Não foi possível carregar os planos: ${error?.message}`);
  return data as unknown as PlanosAdmin;
}

// ── Asaas ────────────────────────────────────────────────────────────────────
export type AlertaAsaas = { id: number; tipo: string; mensagem: string; detalhes: Record<string, unknown>; em: string; loja_id: string | null; loja: string | null };
export type AvisoAsaas = {
  id: string;
  evento: string;
  pagamento_id: string | null;
  recebido_em: string;
  processado_em: string | null;
  resultado: string | null;
  erro: string | null;
  tentativas: number;
  loja: string | null;
};
export type AsaasAdmin = { config: { multa: number; juros: number }; alertas: AlertaAsaas[]; eventos: AvisoAsaas[] };

/** Multa e juros, alertas em aberto (estorno, pagamento duplicado…) e os últimos avisos do Asaas. */
export async function getAsaasAdmin(): Promise<AsaasAdmin> {
  await exigirAdminSaas();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_asaas");
  if (error || !data) throw new Error(`Não foi possível carregar o Asaas: ${error?.message}`);
  return data as unknown as AsaasAdmin;
}
