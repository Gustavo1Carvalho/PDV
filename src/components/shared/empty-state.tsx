import { cn } from "@/lib/utils";

type Ilustracao = "carrinho" | "cupom" | "caixa" | "busca";

/**
 * Ilustrações em traço fino, neutras, com um único detalhe em laranja.
 * Desenhadas em 120×96 para ficarem leves em qualquer tamanho.
 */
function Illustration({ name }: { name: Ilustracao }) {
  const stroke = "var(--muted-foreground)";
  const common = { fill: "none", stroke, strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 120 96" className="h-20 w-auto" aria-hidden>
      <ellipse cx="60" cy="86" rx="38" ry="4" fill="var(--muted)" />
      {name === "carrinho" && (
        <g {...common}>
          <path d="M22 22h10l9 40h44l8-28H38" />
          <circle cx="46" cy="74" r="5" />
          <circle cx="80" cy="74" r="5" />
          <path d="M50 44h32M52 52h26" strokeOpacity=".5" />
          <circle cx="88" cy="18" r="6" fill="var(--brand)" stroke="none" />
          <path d="M85.5 18h5M88 15.5v5" stroke="#fff" />
        </g>
      )}
      {name === "cupom" && (
        <g {...common}>
          <path d="M38 12h44v66l-5.5-4-5.5 4-5.5-4-5.5 4-5.5-4-5.5 4-5.5-4-5.5 4V12Z" />
          <path d="M46 26h28M46 34h20M46 42h24" strokeOpacity=".5" />
          <path d="M46 56h28" />
          <rect x="64" y="52" width="10" height="8" rx="2" fill="var(--brand)" stroke="none" />
        </g>
      )}
      {name === "caixa" && (
        <g {...common}>
          <path d="M24 36 60 22l36 14v34L60 84 24 70V36Z" />
          <path d="M24 36l36 14 36-14M60 50v34" />
          <path d="M42 29l36 14v10" strokeOpacity=".5" />
          <circle cx="60" cy="14" r="5" fill="var(--brand)" stroke="none" />
        </g>
      )}
      {name === "busca" && (
        <g {...common}>
          <circle cx="54" cy="44" r="22" />
          <path d="m70 60 16 16" strokeWidth="3" />
          <path d="M46 44h16" strokeOpacity=".5" />
          <circle cx="76" cy="22" r="4" fill="var(--brand)" stroke="none" />
        </g>
      )}
    </svg>
  );
}

export function EmptyState({
  illustration,
  title,
  description,
  action,
  className,
}: {
  illustration: Ilustracao;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-3 px-6 py-10 text-center animate-fade-up", className)}>
      <Illustration name={illustration} />
      <div className="flex max-w-xs flex-col gap-1">
        <p className="text-[15px] font-medium">{title}</p>
        {description && <p className="text-sm text-pretty text-muted-foreground">{description}</p>}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
