"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, Loader2Icon, PrinterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { capitalizar, formatMes } from "@/lib/format";

/** Mês do relatório: anterior / lista / próximo. Navega pela URL (?mes=2026-11). */
export function SeletorMes({ mes, meses }: { mes: string; meses: string[] }) {
  const router = useRouter();
  const [carregando, start] = useTransition();
  const i = meses.indexOf(mes);
  const anterior = meses[i + 1];
  const proximo = i > 0 ? meses[i - 1] : undefined;
  const ir = (m: string) => start(() => router.push(`/relatorios?mes=${m}`));

  return (
    <div className="flex items-center gap-1" aria-busy={carregando}>
      <Button variant="outline" size="icon" asChild={!!anterior} disabled={!anterior} aria-label="Mês anterior">
        {anterior ? (
          <Link href={`/relatorios?mes=${anterior}`}>
            <ChevronLeftIcon />
          </Link>
        ) : (
          <ChevronLeftIcon />
        )}
      </Button>
      <Select value={mes} onValueChange={ir}>
        <SelectTrigger className="w-48 pointer-coarse:h-11" aria-label="Mês do relatório">
          {carregando && <Loader2Icon className="animate-spin" />}
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {meses.map((m) => (
            <SelectItem key={m} value={m}>
              {capitalizar(formatMes(m))}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button variant="outline" size="icon" asChild={!!proximo} disabled={!proximo} aria-label="Próximo mês">
        {proximo ? (
          <Link href={`/relatorios?mes=${proximo}`}>
            <ChevronRightIcon />
          </Link>
        ) : (
          <ChevronRightIcon />
        )}
      </Button>
    </div>
  );
}

/** Imprimir / salvar em PDF (o navegador oferece "Salvar como PDF") e baixar a planilha. */
export function AcoesRelatorio({ mes }: { mes: string }) {
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" onClick={() => window.print()}>
        <PrinterIcon /> Imprimir / PDF
      </Button>
      <Button variant="outline" asChild>
        <a href={`/relatorios/planilha?mes=${mes}`} download>
          <DownloadIcon /> Planilha
        </a>
      </Button>
    </div>
  );
}
