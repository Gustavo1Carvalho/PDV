import type { Enums } from "@/types/database";

type Papel = Enums<"papel">;

export const NOME_PAPEL: Record<Papel, string> = { operador: "Operador", gerente: "Gerente", dono: "Dono" };

export const RESUMO_PAPEL: Record<Papel, string> = {
  operador: "Vende, cuida do próprio caixa e atende os clientes.",
  gerente: "Tudo do operador, mais produtos, preços, estoque, custos e a loja toda nos relatórios.",
  dono: "Tudo do gerente, mais equipe, convites e as configurações da loja.",
};

/** true = pode; texto = pode, com essa condição; false = não pode. */
type Pode = boolean | string;
export type LinhaPermissao = { acao: string; operador: Pode; gerente: Pode; dono: Pode };
export type GrupoPermissao = { grupo: string; linhas: LinhaPermissao[] };

/**
 * O que cada papel pode fazer. Quem garante é o banco (funções e RLS); esta
 * tabela só explica. Mantenha igual às regras das migrações.
 */
export function tabelaPermissoes(descontoMaxOperador: number): GrupoPermissao[] {
  const desconto = `até ${Math.round(descontoMaxOperador * 100)}%`;
  return [
    {
      grupo: "Venda e caixa",
      linhas: [
        { acao: "Vender, abrir e fechar o próprio caixa", operador: true, gerente: true, dono: true },
        { acao: "Dar desconto", operador: desconto, gerente: "sem limite", dono: "sem limite" },
        { acao: "Sangria e suprimento", operador: "no próprio caixa", gerente: "qualquer caixa", dono: "qualquer caixa" },
        { acao: "Fechar o caixa de outra pessoa", operador: false, gerente: true, dono: true },
        { acao: "Cancelar venda (com motivo)", operador: "do próprio caixa aberto", gerente: "qualquer venda", dono: "qualquer venda" },
        { acao: "Ver vendas e painel", operador: "só as próprias", gerente: "a loja toda", dono: "a loja toda" },
      ],
    },
    {
      grupo: "Clientes e fiado",
      linhas: [
        { acao: "Cadastrar e editar clientes", operador: true, gerente: true, dono: true },
        { acao: "Definir limite de crédito e desativar cliente", operador: false, gerente: true, dono: true },
        { acao: "Vender a prazo acima do limite", operador: false, gerente: "com aviso", dono: "com aviso" },
        { acao: "Receber fiado", operador: "no próprio caixa", gerente: "no próprio caixa", dono: "no próprio caixa" },
        { acao: "Estornar recebimento (caixa ainda aberto)", operador: "do próprio caixa", gerente: "qualquer caixa", dono: "qualquer caixa" },
        { acao: "Ver o total a prazo em aberto no painel", operador: false, gerente: true, dono: true },
      ],
    },
    {
      grupo: "Produtos e estoque",
      linhas: [
        { acao: "Acrescentar código de barras a um produto", operador: true, gerente: true, dono: true },
        { acao: "Remover código de barras", operador: false, gerente: true, dono: true },
        { acao: "Cadastrar produtos, mudar preços e importar planilha", operador: false, gerente: true, dono: true },
        { acao: "Entrada de mercadoria, contagem e ajuste de estoque", operador: false, gerente: true, dono: true },
        { acao: "Ver custo e lucro", operador: false, gerente: true, dono: true },
        { acao: "Nomes para a tela de venda (vendedor, frentista, entregador)", operador: false, gerente: true, dono: true },
      ],
    },
    {
      grupo: "Loja e equipe",
      linhas: [
        { acao: "Ver a equipe", operador: false, gerente: true, dono: true },
        { acao: "Convidar pessoas, mudar papel e desativar acesso", operador: false, gerente: false, dono: true },
        { acao: "Dados da loja, desconto máximo e venda sem estoque", operador: false, gerente: false, dono: true },
        { acao: "Etiqueta da balança", operador: false, gerente: false, dono: true },
      ],
    },
  ];
}
