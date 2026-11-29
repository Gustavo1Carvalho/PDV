import { cn } from "@/lib/utils";

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-current/20 bg-current/10 px-1 font-mono text-[10.5px] leading-none font-medium",
        "pointer-coarse:hidden",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
