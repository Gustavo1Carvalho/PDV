import {
  ChartColumnIcon,
  LayoutDashboardIcon,
  PackageIcon,
  ReceiptTextIcon,
  SettingsIcon,
  ShoppingBasketIcon,
  UsersIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  Icon: LucideIcon;
  /** aparece na barra inferior do celular */
  mobile?: boolean;
};

export const NAV_PRINCIPAL: NavItem[] = [
  { href: "/painel", label: "Painel", Icon: LayoutDashboardIcon, mobile: true },
  { href: "/vender", label: "Vender", Icon: ShoppingBasketIcon, mobile: true },
  { href: "/caixa", label: "Caixa", Icon: WalletIcon, mobile: true },
  { href: "/vendas", label: "Vendas", Icon: ReceiptTextIcon, mobile: true },
  { href: "/produtos", label: "Produtos", Icon: PackageIcon },
  { href: "/clientes", label: "Clientes", Icon: UsersIcon },
  { href: "/relatorios", label: "Relatórios", Icon: ChartColumnIcon },
];

export const NAV_SECUNDARIA: NavItem[] = [{ href: "/configuracoes", label: "Configurações", Icon: SettingsIcon }];

export function isAtivo(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
