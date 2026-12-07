import { describe, expect, it } from "vitest";
import { formatarCNPJ, formatarDocumento, formatarTelefone, validarCNPJ, validarCPF, validarDocumento, validarTelefone } from "./br";

describe("CNPJ", () => {
  it("aceita CNPJ numérico válido, com ou sem máscara", () => {
    expect(validarCNPJ("11.222.333/0001-81")).toBe(true);
    expect(validarCNPJ("11222333000181")).toBe(true);
  });

  it("aceita CNPJ alfanumérico (exemplo oficial da Receita)", () => {
    expect(validarCNPJ("12.ABC.345/01DE-35")).toBe(true);
    expect(validarCNPJ("12abc34501de35")).toBe(true);
  });

  it.each(["11.222.333/0001-82", "00000000000000", "1122233300018", "12.ABC.345/01DE-36", "12.ABC.345/01DE-3A"])(
    "rejeita %s",
    (c) => expect(validarCNPJ(c)).toBe(false),
  );

  it("formata", () => {
    expect(formatarCNPJ("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatarCNPJ("12abc34501de35")).toBe("12.ABC.345/01DE-35");
    expect(formatarCNPJ("1122")).toBe("11.22");
  });
});

describe("CPF", () => {
  it("valida dígitos", () => {
    expect(validarCPF("529.982.247-25")).toBe(true);
    expect(validarCPF("529.982.247-24")).toBe(false);
    expect(validarCPF("111.111.111-11")).toBe(false);
  });
});

describe("telefone", () => {
  it("celular e fixo com DDD", () => {
    expect(validarTelefone("(11) 98765-4321")).toBe(true);
    expect(validarTelefone("(11) 3456-7890")).toBe(true);
    expect(validarTelefone("(11) 8765-43210")).toBe(false); // 11 dígitos sem 9
    expect(validarTelefone("98765-4321")).toBe(false); // sem DDD
  });

  it("formata enquanto digita", () => {
    expect(formatarTelefone("11")).toBe("(11");
    expect(formatarTelefone("119876")).toBe("(11) 9876");
    expect(formatarTelefone("1134567890")).toBe("(11) 3456-7890");
    expect(formatarTelefone("11987654321")).toBe("(11) 98765-4321");
  });
});

describe("documento (CPF ou CNPJ)", () => {
  it("valida e formata conforme o tamanho", () => {
    expect(validarDocumento("529.982.247-25")).toBe(true);
    expect(validarDocumento("529.982.247-24")).toBe(false);
    expect(validarDocumento("11.222.333/0001-81")).toBe(true);
    expect(validarDocumento("12.ABC.345/01DE-35")).toBe(true);
    expect(formatarDocumento("52998224725")).toBe("529.982.247-25");
    expect(formatarDocumento("5299822")).toBe("529.982.2");
    expect(formatarDocumento("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatarDocumento("12abc34501de35")).toBe("12.ABC.345/01DE-35");
  });
});
