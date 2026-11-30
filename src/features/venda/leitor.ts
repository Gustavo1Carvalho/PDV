/**
 * Leitor de código de barras USB ("modo teclado"): digita o código inteiro
 * muito rápido e termina com Enter. Uma pessoa digita com 60–150 ms entre
 * teclas; o leitor, em média, com menos de 30 ms. Detectamos pela VELOCIDADE
 * MÉDIA da sequência (as primeiras teclas podem chegar atrasadas quando o
 * computador está ocupado).
 *
 * Regra de ouro: NUNCA perder o que a pessoa digita num campo.
 *  - Foco na busca: o próprio campo recebe o código e trata o Enter.
 *  - Foco em outro campo de texto: nenhuma tecla é bloqueada. Se no Enter a
 *    sequência foi de leitor, o campo volta ao valor anterior e o produto entra.
 *  - Foco fora de campos (botão, área vazia): a rajada é engolida (evita que
 *    um espaço "clique" no botão) e vira código no Enter.
 */
export const LIMIAR_MEDIO_MS = 35; // média abaixo disto = leitor
export const PAUSA_MS = 100; // intervalo acima disto = nova sequência
export const MINIMO_CARACTERES = 4;

export type Foco = "busca" | "campo" | "outro";

export type Acao =
  | { tipo: "passar"; inicio?: boolean } // tecla segue normal; inicio = começou uma sequência nova
  | { tipo: "engolir" } // impede a tecla (rajada do leitor fora de campos)
  | { tipo: "codigo"; codigo: string; restaurar: boolean }; // sequência rápida + Enter = código lido

export function criarDetector(limiarMedio = LIMIAR_MEDIO_MS, pausa = PAUSA_MS, minimo = MINIMO_CARACTERES) {
  let buffer = "";
  let inicio = 0;
  let ultimo = -Infinity;

  const zerar = () => {
    buffer = "";
    ultimo = -Infinity;
  };

  return {
    tecla(key: string, ts: number, foco: Foco): Acao {
      const intervalo = ts - ultimo;
      if (key.length === 1) {
        if (intervalo > pausa) {
          buffer = key;
          inicio = ts;
          ultimo = ts;
          return { tipo: "passar", inicio: true };
        }
        buffer += key;
        ultimo = ts;
        return foco === "outro" && intervalo < limiarMedio ? { tipo: "engolir" } : { tipo: "passar" };
      }
      if (key === "Enter") {
        const media = buffer.length > 1 ? (ultimo - inicio) / (buffer.length - 1) : Infinity;
        const ehLeitor = intervalo <= pausa && buffer.length >= minimo && media < limiarMedio;
        const codigo = buffer;
        zerar();
        if (ehLeitor && foco !== "busca") return { tipo: "codigo", codigo, restaurar: foco === "campo" };
        return { tipo: "passar" };
      }
      if (key !== "Shift") zerar(); // setas, Tab, Backspace… encerram a sequência
      return { tipo: "passar" };
    },
  };
}
