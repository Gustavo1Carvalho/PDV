import { CheckIcon, MinusIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { NOME_PAPEL, RESUMO_PAPEL, tabelaPermissoes } from "../papeis";

const PAPEIS = ["operador", "gerente", "dono"] as const;

/** O que cada papel pode fazer (o banco é quem garante; aqui só explica). */
export function Permissoes({ descontoMaxOperador, meuPapel }: { descontoMaxOperador: number; meuPapel: (typeof PAPEIS)[number] }) {
  const grupos = tabelaPermissoes(descontoMaxOperador);
  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-2 sm:grid-cols-3">
        {PAPEIS.map((p) => (
          <li key={p} className={cn("flex flex-col gap-0.5 rounded-xl border p-3 text-sm", p === meuPapel && "border-foreground/30 bg-muted")}>
            <span className="font-medium">
              {NOME_PAPEL[p]}
              {p === meuPapel && <span className="font-normal text-muted-foreground"> · você</span>}
            </span>
            <span className="text-xs text-muted-foreground">{RESUMO_PAPEL[p]}</span>
          </li>
        ))}
      </ul>
      <div className="relative overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[34rem] text-sm">
          <caption className="sr-only">O que cada papel pode fazer</caption>
          <thead>
            <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 font-medium">
                O que
              </th>
              {PAPEIS.map((p) => (
                <th key={p} scope="col" className="w-32 px-3 py-2.5 text-center font-medium">
                  {NOME_PAPEL[p]}
                </th>
              ))}
            </tr>
          </thead>
          {grupos.map((g) => (
            <tbody key={g.grupo} className="divide-y border-b last:border-b-0">
              <tr>
                <th scope="colgroup" colSpan={4} className="bg-muted/30 px-4 py-2 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {g.grupo}
                </th>
              </tr>
              {g.linhas.map((l) => (
                <tr key={l.acao}>
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">
                    {l.acao}
                  </th>
                  {PAPEIS.map((p) => (
                    <td key={p} className="px-3 py-2.5 text-center">
                      <Celula valor={l[p]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

function Celula({ valor }: { valor: boolean | string }) {
  if (valor === true)
    return (
      <span className="inline-flex justify-center" title="Pode">
        <CheckIcon className="size-4" aria-hidden />
        <span className="sr-only">Pode</span>
      </span>
    );
  if (valor === false)
    return (
      <span className="inline-flex justify-center text-muted-foreground/60" title="Não pode">
        <MinusIcon className="size-4" aria-hidden />
        <span className="sr-only">Não pode</span>
      </span>
    );
  return <span className="text-xs text-muted-foreground">{valor}</span>;
}
