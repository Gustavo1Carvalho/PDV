/**
 * Trava do "demo:hoje:producao": no banco de PRODUÇÃO o script de
 * demonstração só pode gravar nas 3 lojas de demonstração. Tudo o que ele
 * grava passa por aqui antes de sair do computador.
 *
 * - As lojas precisam ser exatamente as 3 (nome certo, marcadas como
 *   demonstração e só com as contas de demonstração como membros).
 * - Toda linha inserida precisa ter loja_id de uma delas.
 * - Só pode alterar caixas já lidos dessas lojas (fechar caixa esquecido).
 * - Apagar, criar loja ou conta: proibido.
 */

export const LOJAS_DEMO = Object.freeze(["Mercadinho Bom Dia", "Posto Rota Sul", "Distribuidora Gelada"]);
export const CONTAS_DEMO = Object.freeze(["demo@balcao.test", "demo-operador@balcao.test"]);

export class ErroTrava extends Error {}

/**
 * Confere as lojas encontradas e devolve a trava.
 * @param {{ id: string; nome: string; demo: boolean; membros: string[] }[]} lojas
 *        lojas criadas pela conta de demonstração, com os e-mails dos membros
 */
export function criarTravaDemo(lojas) {
  const nomes = lojas.map((l) => l.nome).sort();
  if (lojas.length !== LOJAS_DEMO.length || JSON.stringify(nomes) !== JSON.stringify([...LOJAS_DEMO].sort())) {
    throw new ErroTrava(`Esperava exatamente as lojas ${LOJAS_DEMO.join(", ")}; encontrei: ${nomes.join(", ") || "nenhuma"}.`);
  }
  for (const l of lojas) {
    if (l.demo !== true) throw new ErroTrava(`${l.nome} não está marcada como demonstração.`);
    const estranhos = l.membros.filter((e) => !CONTAS_DEMO.includes(e));
    if (estranhos.length) throw new ErroTrava(`${l.nome} tem membros que não são de demonstração.`);
  }
  const permitidas = new Set(lojas.map((l) => l.id));
  const caixasLidos = new Set();

  return {
    permitidas,
    /** Caixas lidos de uma loja permitida (os únicos que podem ser alterados). */
    registrarCaixas(lojaId, caixas) {
      if (!permitidas.has(lojaId)) throw new ErroTrava("Caixa de loja fora da demonstração.");
      for (const c of caixas) caixasLidos.add(c.id);
    },
    /** @param {string} tabela @param {Record<string, unknown>[]} linhas */
    conferirInsercao(tabela, linhas) {
      for (const l of linhas) {
        if (!permitidas.has(/** @type {string} */ (l.loja_id))) {
          throw new ErroTrava(`Tentativa de gravar em ${tabela} fora das lojas de demonstração. Nada desta parte foi gravado.`);
        }
      }
    },
    /** @param {string} tabela @param {string} id */
    conferirAtualizacao(tabela, id) {
      if (tabela !== "caixas" || !caixasLidos.has(id)) {
        throw new ErroTrava(`Alteração não permitida em ${tabela} (${id}).`);
      }
    },
  };
}
