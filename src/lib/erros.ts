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
