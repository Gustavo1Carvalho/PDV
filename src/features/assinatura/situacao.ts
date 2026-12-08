import { formatDia } from "@/lib/format";
import { formatBRL } from "@/lib/money";

/** Situação de cobrança da loja, calculada no banco (_situacao_loja). */
export type StatusLoja = "demo" | "sem_cobranca" | "cortesia" | "liberada" | "bloqueada" | "aguardando" | "vencida" | "em_dia";

export type Situacao = {
  status: StatusLoja;
  /** pode vender e mexer no sistema */
  operante: boolean;
  motivo?: "manual" | "atraso";
  mensalidade_id?: string | null;
  /** mensalidade em aberto mais antiga */
  vencimento?: string | null;
  valor?: number | null;
  carencia_dias?: number;
  dias_atraso?: number;
  dias_para_bloqueio?: number;
  dias_para_vencer?: number;
  avisar?: boolean;
  /** sem mensalidade em aberto: a próxima prevista (ainda não gerada) */
  proxima?: { vencimento: string; valor: number } | null;
  /** fim da cortesia ou da liberação (nulo = sem prazo) */
  ate?: string | null;
  dias_restantes?: number;
  /** WhatsApp comercial do Balcão PDV (55 + DDD + número) */
  whatsapp?: string | null;
};

export const STATUS_NOME: Record<StatusLoja, string> = {
  em_dia: "Em dia",
  vencida: "Vencida",
  bloqueada: "Bloqueada",
  aguardando: "Aguardando 1º pagamento",
  cortesia: "Cortesia",
  liberada: "Liberada",
  demo: "Demonstração",
  sem_cobranca: "Sem cobrança",
};

/** Cor do selo da situação. */
export const STATUS_TOM: Record<StatusLoja, "positivo" | "aviso" | "negativo" | "neutro"> = {
  em_dia: "positivo",
  vencida: "aviso",
  bloqueada: "negativo",
  aguardando: "aviso",
  cortesia: "neutro",
  liberada: "neutro",
  demo: "neutro",
  sem_cobranca: "neutro",
};

export function linkWhatsapp(numero: string | null | undefined, texto?: string): string | null {
  if (!numero) return null;
  return `https://wa.me/${numero}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
}

const emDias = (n: number) => (n <= 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias`);

/** Texto da faixa no topo do sistema; null = sem faixa. */
export function faixaAssinatura(s: Situacao, podeVerAssinatura: boolean): { tom: "aviso" | "perigo"; texto: string } | null {
  if (s.status === "vencida") {
    const d = s.dias_para_bloqueio ?? 0;
    return { tom: "perigo", texto: `Mensalidade vencida. O sistema será bloqueado em ${d} ${d === 1 ? "dia" : "dias"}.` };
  }
  if (!podeVerAssinatura) return null;
  if (s.status === "em_dia" && s.avisar && s.vencimento && s.valor != null) {
    return {
      tom: "aviso",
      texto: `Sua mensalidade de ${formatBRL(s.valor)} vence ${emDias(s.dias_para_vencer ?? 0)} (${formatDia(s.vencimento)}).`,
    };
  }
  if (s.status === "cortesia" && s.avisar && s.ate) {
    return {
      tom: "aviso",
      texto: `Sua cortesia termina ${emDias(s.dias_restantes ?? 0)} (${formatDia(s.ate)}). Depois disso, a mensalidade passa a ser cobrada.`,
    };
  }
  return null;
}

/** Tela de bloqueio: título e explicação. */
export function bloqueio(s: Situacao): { titulo: string; texto: string } {
  if (s.status === "aguardando") {
    return {
      titulo: "Sua loja está quase pronta",
      texto: "Ela é liberada assim que a primeira mensalidade for paga. Tudo o que você cadastrar fica guardado.",
    };
  }
  if (s.motivo === "atraso") {
    return {
      titulo: "Sistema bloqueado por mensalidade em atraso",
      texto: "Seus dados estão guardados. Assim que a mensalidade for paga, o sistema volta a funcionar.",
    };
  }
  return { titulo: "Loja bloqueada", texto: "Seus dados estão guardados. Fale com o Balcão PDV para liberar." };
}

export const FORMA_PAGAMENTO_NOME: Record<string, string> = {
  pix: "Pix",
  boleto: "Boleto",
  cartao: "Cartão",
  transferencia: "Transferência",
  dinheiro: "Dinheiro",
  desconto: "Desconto (sem cobrança)",
  outro: "Outro",
};
