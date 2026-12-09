/**
 * Trava do banco de produção.
 *
 * O projeto do Supabase abaixo guarda as lojas e os clientes de verdade.
 * Nenhum teste automático, seed ou script de demonstração pode rodar contra
 * ele: esses só aceitam o projeto de TESTES (.env.teste.local) ou um banco
 * local. O site publicado e as migrações (`npm run db:push:producao`) usam a
 * produção; o `npm run dev` usa o projeto de testes.
 *
 * Arquivo .mjs de propósito: é lido pelo site (TypeScript), pela configuração
 * dos testes e pelos scripts em Node puro, sem duplicar a lista.
 */

/** Projetos do Supabase com dados reais (o "ref" que aparece no endereço). */
export const PROJETOS_PROTEGIDOS = Object.freeze(["mmqebadodeazlecvtufg"]);

/**
 * "Ref" do projeto a partir do endereço do Supabase
 * (https://<ref>.supabase.co → <ref>), ou null se não for um projeto na nuvem.
 * @param {string | undefined | null} url
 * @returns {string | null}
 */
export function refDoProjeto(url) {
  const host = hostDe(url);
  const m = host?.match(/^([a-z0-9]+)\.supabase\.(co|com|in)$/);
  return m ? m[1] : null;
}

/**
 * O endereço é de um projeto com dados reais?
 * @param {string | undefined | null} url
 */
export function ehBancoProtegido(url) {
  const ref = refDoProjeto(url);
  return ref !== null && PROJETOS_PROTEGIDOS.includes(ref);
}

/**
 * O endereço é de um banco que roda neste computador?
 * @param {string | undefined | null} url
 */
export function ehBancoLocal(url) {
  const host = hostDe(url);
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
}

/**
 * Para testes, seeds e scripts de demonstração: só seguem com um banco local
 * ou com o projeto de TESTES (o "ref" em SUPABASE_PROJETO_TESTES, no
 * .env.teste.local). O de produção é recusado sempre, mesmo que alguém o
 * coloque como projeto de testes. Sem endereço nenhum também passa (aí não há
 * banco para mexer).
 * @param {string | undefined | null} url
 * @param {string} oQue  quem está pedindo, para a mensagem (ex.: "Os testes de navegador")
 * @param {string | undefined} [refTestes]  padrão: process.env.SUPABASE_PROJETO_TESTES
 */
export function exigirBancoDeTeste(url, oQue, refTestes = process.env.SUPABASE_PROJETO_TESTES) {
  if (!url || ehBancoLocal(url)) return;
  const ref = refDoProjeto(url);
  if (ehBancoDeTestes(url, refTestes)) return;
  const alvo = ehBancoProtegido(url) ? "o banco de PRODUÇÃO (lojas e clientes reais)" : `um banco que não é o de testes (${ref ?? hostDe(url) ?? url})`;
  throw new Error(
    `\n✖ ${oQue} não podem rodar contra ${alvo}.\n` +
      "  Testes, seeds e scripts de demonstração só rodam no projeto de TESTES\n" +
      "  (.env.teste.local, com SUPABASE_PROJETO_TESTES) ou num banco local.\n" +
      "  Nada foi alterado.\n",
  );
}

/**
 * O endereço é do projeto de testes declarado (e não é o de produção)?
 * @param {string | undefined | null} url
 * @param {string | undefined} [refTestes]
 */
export function ehBancoDeTestes(url, refTestes = process.env.SUPABASE_PROJETO_TESTES) {
  const ref = refDoProjeto(url);
  const alvo = (refTestes ?? "").trim();
  return ref !== null && alvo !== "" && ref === alvo && !PROJETOS_PROTEGIDOS.includes(ref);
}

/** @param {string | undefined | null} url */
function hostDe(url) {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}
