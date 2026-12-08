import Link from "next/link";
import { CircleAlertIcon, LockIcon, LogOutIcon, MessageCircleIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sair } from "@/features/auth/actions";
import { cn } from "@/lib/utils";
import { bloqueio, faixaAssinatura, linkWhatsapp, type Situacao } from "../situacao";

/** Faixa no topo do sistema: vencimento chegando, mensalidade vencida ou fim da cortesia. */
export function FaixaAssinatura({ situacao, podeVerAssinatura }: { situacao: Situacao; podeVerAssinatura: boolean }) {
  const f = faixaAssinatura(situacao, podeVerAssinatura);
  if (!f) return null;
  const Icone = f.tom === "perigo" ? CircleAlertIcon : TriangleAlertIcon;
  return (
    <div
      role={f.tom === "perigo" ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm sm:px-6 lg:px-10 print:hidden",
        f.tom === "perigo" ? "bg-negative-soft text-negative" : "bg-warning-soft text-warning",
      )}
    >
      <Icone className="size-4 shrink-0" aria-hidden />
      <span className="font-medium text-pretty">{f.texto}</span>
      {podeVerAssinatura ? (
        <Link href="/assinatura" className="font-medium underline underline-offset-4">
          {situacao.status === "cortesia" ? "Ver assinatura" : "Pagar agora"}
        </Link>
      ) : (
        <span>Avise o dono da loja.</span>
      )}
    </div>
  );
}

/** No lugar da tela pedida, quando a loja está bloqueada ou esperando a 1ª mensalidade. */
export function TelaBloqueio({ situacao, podeVerAssinatura, loja }: { situacao: Situacao; podeVerAssinatura: boolean; loja: string }) {
  const b = bloqueio(situacao);
  const zap = linkWhatsapp(situacao.whatsapp, `Olá! Sou da loja ${loja} no Balcão PDV.`);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center animate-fade-up">
      <span className="grid size-12 place-items-center rounded-full bg-secondary">
        <LockIcon className="size-5 text-muted-foreground" aria-hidden />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold tracking-tight text-balance">{b.titulo}</h1>
        <p className="text-sm text-pretty text-muted-foreground">{b.texto}</p>
        {!podeVerAssinatura && <p className="text-sm text-muted-foreground">Avise o dono da loja.</p>}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        {podeVerAssinatura && situacao.motivo !== "manual" && (
          <Button asChild>
            <Link href="/assinatura">{situacao.status === "aguardando" ? "Ver a primeira mensalidade" : "Pagar a mensalidade"}</Link>
          </Button>
        )}
        {zap && (
          <Button asChild variant="outline">
            <a href={zap} target="_blank" rel="noopener noreferrer">
              <MessageCircleIcon /> Falar com o Balcão PDV
            </a>
          </Button>
        )}
      </div>
      <form action={sair}>
        <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
          <LogOutIcon /> Sair
        </Button>
      </form>
    </div>
  );
}
