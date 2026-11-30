import { describe, expect, it } from "vitest";
import { criarLojaSchema } from "./schemas";

describe("criarLojaSchema", () => {
  it("normaliza CNPJ e telefone e aceita campos opcionais vazios", () => {
    expect(criarLojaSchema.parse({ segmento: "posto", nome: "  Posto Estrela ", cnpj: "", telefone: "" })).toEqual({
      segmento: "posto",
      nome: "Posto Estrela",
      cnpj: undefined,
      telefone: undefined,
    });
    expect(
      criarLojaSchema.parse({ segmento: "comercio", nome: "Mercadinho", cnpj: "12.abc.345/01de-35", telefone: "(11) 98765-4321" }),
    ).toMatchObject({ cnpj: "12ABC34501DE35", telefone: "11987654321" });
  });

  it("explica cada erro em português", () => {
    const r = criarLojaSchema.safeParse({ segmento: "padaria", nome: "X", cnpj: "11.111.111/1111-11", telefone: "123" });
    expect(r.success).toBe(false);
    const msgs = Object.fromEntries(r.error!.issues.map((i) => [i.path[0], i.message]));
    expect(msgs).toEqual({
      segmento: "Escolha o tipo do seu negócio.",
      nome: "O nome precisa de pelo menos 2 letras.",
      cnpj: "CNPJ inválido. Confira os números e letras.",
      telefone: "Telefone inválido. Use DDD + número.",
    });
  });
});
