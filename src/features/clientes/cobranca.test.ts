import { describe, expect, it } from "vitest";
import { linkCobranca, mensagemCobranca } from "./cobranca";

describe("mensagem de cobrança", () => {
  it("com chave Pix", () => {
    expect(mensagemCobranca({ cliente: "MARIA DA SILVA", loja: "Mercadinho Bom Dia", saldo: 13250, chavePix: " pix@bomdia.com.br " })).toBe(
      "Olá, Maria! Aqui é do Mercadinho Bom Dia.\nSeu saldo em aberto conosco é de R$ 132,50.\nQuando puder, passe aqui para acertar.\nPode pagar pelo Pix: pix@bomdia.com.br\nObrigado!",
    );
  });

  it("sem chave Pix, a linha do Pix não sai", () => {
    const m = mensagemCobranca({ cliente: "João", loja: "Posto Rota Sul", saldo: 5000, chavePix: "" });
    expect(m).not.toContain("Pix");
    expect(m.split("\n")).toHaveLength(4);
  });
});

describe("link do WhatsApp", () => {
  it("usa o telefone do cliente com 55 e a mensagem", () => {
    expect(linkCobranca("(11) 98765-4321", "Oi & tchau")).toBe("https://wa.me/5511987654321?text=Oi%20%26%20tchau");
    expect(linkCobranca("5511987654321", "x")).toBe("https://wa.me/5511987654321?text=x");
    expect(linkCobranca("1133334444", "x")).toBe("https://wa.me/551133334444?text=x");
  });

  it("sem telefone válido, sem link", () => {
    for (const t of [null, "", "98765-4321", "(01) 98765-4321", "123"]) expect(linkCobranca(t, "x")).toBeNull();
  });
});
