/**
 * Mensagem para o usuário a partir de um erro do Supabase/PostgREST.
 * As funções SQL do Balcão levantam mensagens de negócio já em português
 * (códigos P0001 e 42501); qualquer outro erro vira uma mensagem genérica.
 */
export function mensagemDoBanco(error: { code?: string; message: string } | null | undefined, padrao = "Não foi possível concluir agora. Tente de novo em instantes."): string {
  if (!error) return padrao;
  if (error.code === "P0001" || error.code === "42501") return error.message;
  return padrao;
}

/** Códigos do Postgres de falha passageira: a operação não aconteceu e pode ser repetida. */
const PASSAGEIROS = new Set(["57014", "40001", "40P01", "53300", "57P01", "57P03", "PGRST000", "PGRST001", "PGRST002", "PGRST003"]);

/**
 * Falha que não é culpa do pedido: o servidor não falou com o banco (internet,
 * banco ocupado ou dormindo, tempo esgotado). Para operações com chave de
 * repetição (como a venda), dá para tentar de novo sem risco de duplicar.
 */
export function falhaPassageira(error: { code?: string } | null | undefined, status?: number): boolean {
  if (!error) return false;
  if (status !== undefined && (status === 0 || status >= 500)) return true;
  if (!error.code) return true; // sem código: a resposta nem chegou (fetch failed)
  return PASSAGEIROS.has(error.code) || error.code.startsWith("08");
}
