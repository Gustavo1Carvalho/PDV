/** Mensagens do Supabase Auth em português, pelo código do erro. */
const MENSAGENS: Record<string, string> = {
  invalid_credentials: "E-mail ou senha incorretos.",
  email_not_confirmed: "Confirme seu e-mail antes de entrar. Procure a mensagem do Balcão PDV na sua caixa de entrada.",
  user_already_exists: "Já existe uma conta com este e-mail. Tente entrar ou recuperar a senha.",
  email_exists: "Já existe uma conta com este e-mail. Tente entrar ou recuperar a senha.",
  weak_password: "Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.",
  same_password: "A nova senha precisa ser diferente da atual.",
  over_email_send_rate_limit: "Muitos e-mails enviados em pouco tempo. Aguarde alguns minutos e tente de novo.",
  over_request_rate_limit: "Muitas tentativas. Aguarde um pouco e tente de novo.",
  signup_disabled: "Novos cadastros estão temporariamente desativados.",
  session_not_found: "Sua sessão expirou. Entre novamente.",
  otp_expired: "Este link expirou. Peça um novo.",
};

export function traduzirErroAuth(error: { code?: string; message: string }): string {
  return (error.code && MENSAGENS[error.code]) || "Não foi possível concluir agora. Tente de novo em instantes.";
}
