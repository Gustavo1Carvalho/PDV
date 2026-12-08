import { nomeProprio } from "@/lib/format";
import { formatBRL } from "@/lib/money";

/** A partir de quantos dias sem pagar o cliente aparece em destaque (igual ao banco). */
export const DIAS_ATRASO_FIADO = 30;

/** Mensagem de cobrança do fiado pelo WhatsApp. Chave Pix só se a loja tiver. */
export function mensagemCobranca({ cliente, loja, saldo, chavePix }: { cliente: string; loja: string; saldo: number; chavePix?: string | null }): string {
  const primeiro = nomeProprio(cliente).split(" ")[0];
  const linhas = [
    `Olá, ${primeiro}! Aqui é do ${loja}.`,
    `Seu saldo em aberto conosco é de ${formatBRL(saldo)}.`,
    "Quando puder, passe aqui para acertar.",
  ];
  const pix = chavePix?.trim();
  if (pix) linhas.push(`Pode pagar pelo Pix: ${pix}`);
  linhas.push("Obrigado!");
  return linhas.join("\n");
}

/** Link do WhatsApp do cliente com a mensagem; null sem telefone válido (DDD + número). */
export function linkCobranca(telefone: string | null | undefined, mensagem: string): string | null {
  let n = (telefone ?? "").replace(/\D/g, "");
  if (/^55\d{10,11}$/.test(n)) n = n.slice(2);
  if (!/^[1-9]{2}\d{8,9}$/.test(n)) return null;
  return `https://wa.me/55${n}?text=${encodeURIComponent(mensagem)}`;
}
