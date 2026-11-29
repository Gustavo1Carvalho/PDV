import { cn } from "@/lib/utils";

/** Marca: um balcão visto de frente (tampo + base), em laranja Brasa. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="9" fill="var(--brand)" />
      <rect x="7" y="10" width="18" height="3.5" rx="1.75" fill="#fff" />
      <path d="M9.5 16h13v5.5a2.5 2.5 0 0 1-2.5 2.5h-8a2.5 2.5 0 0 1-2.5-2.5V16Z" fill="#fff" fillOpacity=".55" />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {!compact && (
        <span className="text-[15px] font-semibold tracking-tight">
          Balcão <span className="font-normal text-muted-foreground">PDV</span>
        </span>
      )}
    </span>
  );
}
