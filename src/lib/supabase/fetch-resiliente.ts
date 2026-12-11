/**
 * fetch do servidor com uma segunda tentativa quando a conexão com o Supabase
 * falha de forma passageira (já vimos "TypeError: fetch failed" no projeto de testes).
 *
 * Só repete quando é seguro:
 * - leitura (GET/HEAD): qualquer falha de rede;
 * - escrita (POST/PATCH/DELETE…): só se a falha foi ANTES de o pedido sair
 *   (sem conexão, nome não resolvido, tempo de conexão esgotado). Assim nada é gravado duas vezes.
 */

const ANTES_DE_ENVIAR = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "ENETUNREACH", "EHOSTUNREACH"]);

function codigoDaFalha(erro: unknown): string | undefined {
  const causa = (erro as { cause?: { code?: string; errors?: { code?: string }[] } })?.cause;
  return causa?.code ?? causa?.errors?.find((e) => e.code)?.code;
}

export function podeRepetir(erro: unknown, metodo: string): boolean {
  if (!(erro instanceof TypeError)) return false; // abort, erro do código etc.
  if (metodo === "GET" || metodo === "HEAD") return true;
  const codigo = codigoDaFalha(erro);
  return codigo !== undefined && ANTES_DE_ENVIAR.has(codigo);
}

export function fetchResiliente({ base = fetch, tentativas = 2, esperaMs = 250 }: { base?: typeof fetch; tentativas?: number; esperaMs?: number } = {}): typeof fetch {
  return async (input, init) => {
    const metodo = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    for (let i = 1; ; i++) {
      try {
        return await base(input, init);
      } catch (erro) {
        if (i >= tentativas || init?.signal?.aborted || !podeRepetir(erro, metodo)) throw erro;
        console.warn(`[supabase] falha de conexão (${codigoDaFalha(erro) ?? "rede"}), tentando de novo`);
        await new Promise((r) => setTimeout(r, esperaMs * i));
      }
    }
  };
}
