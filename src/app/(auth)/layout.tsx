import Link from "next/link";
import { FuelIcon, ShoppingBasketIcon, TruckIcon } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { formatBRL } from "@/lib/money";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-10">
        <Link href="/" className="w-fit">
          <Logo />
        </Link>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-xs text-muted-foreground">© 2026 Balcão PDV</p>
      </div>

      <aside className="relative hidden overflow-hidden border-l bg-muted/60 lg:flex lg:flex-col lg:justify-center lg:px-14">
        <div className="flex max-w-md flex-col gap-8">
          <div className="flex flex-col gap-3">
            <h2 className="text-3xl font-semibold tracking-tight">Venda rápido. Feche o caixa sem susto.</h2>
            <p className="text-pretty text-muted-foreground">
              Um ponto de venda feito para o balcão brasileiro: código de barras, quilo, fiado, bomba de combustível e caixa fechada.
            </p>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-pop">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium tracking-wider uppercase">Total</span>
              <span className="num">3 itens</span>
            </div>
            <span className="num text-5xl leading-none font-semibold tracking-tighter">{formatBRL(12740)}</span>
            <div className="flex flex-col divide-y text-sm">
              <div className="flex justify-between py-2"><span>Gasolina comum · 7,949 L</span><span className="num">{formatBRL(5000)}</span></div>
              <div className="flex justify-between py-2"><span>Cerveja lata 350 ml · 1 cx</span><span className="num">{formatBRL(4490)}</span></div>
              <div className="flex justify-between py-2"><span>Pão francês · 1,250 kg</span><span className="num">{formatBRL(2113)}</span></div>
            </div>
          </div>

          <ul className="grid grid-cols-3 gap-3 text-sm">
            {[
              { Icon: ShoppingBasketIcon, t: "Comércio" },
              { Icon: FuelIcon, t: "Posto" },
              { Icon: TruckIcon, t: "Distribuidora" },
            ].map(({ Icon, t }) => (
              <li key={t} className="flex flex-col items-start gap-2 rounded-xl border bg-card p-3">
                <Icon className="size-4 text-muted-foreground" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
