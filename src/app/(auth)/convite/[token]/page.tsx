import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AceitarConvite, CadastroConvite } from "@/features/equipe/components/aceitar-convite";
import { NOME_PAPEL, RESUMO_PAPEL } from "@/features/equipe/papeis";
import { verConvite } from "@/features/equipe/queries";
import { getUsuario } from "@/lib/auth";
import { formatData } from "@/lib/format";
import { TituloAuth } from "../../_titulo";

export const metadata: Metadata = { title: "Convite", robots: { index: false } };

export default function ConvitePage({ params }: PageProps<"/convite/[token]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Convite params={params} />
    </Suspense>
  );
}

const PROBLEMA: Record<"expirado" | "aceito" | "cancelado", { titulo: string; texto: string }> = {
  expirado: { titulo: "Este convite venceu", texto: "Peça um convite novo para quem mandou o link." },
  aceito: { titulo: "Este convite já foi usado", texto: "Cada link funciona uma vez só. Se a conta é sua, é só entrar." },
  cancelado: { titulo: "Este convite foi cancelado", texto: "Fale com quem mandou o link se ainda precisar de acesso." },
};

async function Convite({ params }: Pick<PageProps<"/convite/[token]">, "params">) {
  const { token } = await params;
  const [convite, usuario] = await Promise.all([verConvite(token), getUsuario()]);

  if (!convite) {
    return <Aviso titulo="Convite não encontrado" texto="Confira se o link chegou inteiro, ou peça um novo para quem mandou." />;
  }
  if (convite.situacao !== "valido") {
    const p = PROBLEMA[convite.situacao];
    return <Aviso titulo={p.titulo} texto={p.texto} />;
  }

  const papel = NOME_PAPEL[convite.papel].toLowerCase();
  const dono = convite.papel === "dono";
  return (
    <>
      <TituloAuth
        titulo={dono ? `Sua loja ${convite.loja} no Balcão PDV` : `Entrar na equipe da ${convite.loja}`}
        subtitulo={
          dono ? (
            <>
              {convite.nome ? `Olá, ${convite.nome.split(" ")[0]}! ` : ""}Crie seu acesso para entrar como <strong className="font-medium text-foreground">dono</strong>. O link vale até{" "}
              {formatData(convite.expiraEm)} e funciona uma vez só.
            </>
          ) : (
            <>
              {convite.convidadoPor} convidou você{convite.nome ? `, ${convite.nome.split(" ")[0]},` : ""} como <strong className="font-medium text-foreground">{papel}</strong>
              .{" "}{RESUMO_PAPEL[convite.papel]} O link vale até {formatData(convite.expiraEm)}.
            </>
          )
        }
      />
      {usuario ? (
        <AceitarConvite token={token} email={usuario.email} loja={convite.loja} />
      ) : (
        <>
          <CadastroConvite token={token} nome={convite.nome ?? ""} />
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Já tem conta no Balcão?{" "}
            <Link href={`/entrar?next=/convite/${token}`} className="font-medium text-foreground underline underline-offset-4">
              Entrar e aceitar
            </Link>
          </p>
        </>
      )}
    </>
  );
}

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <>
      <TituloAuth titulo={titulo} subtitulo={texto} />
      <Link href="/entrar" className="w-fit text-sm font-medium underline underline-offset-4">
        Ir para a tela de entrar
      </Link>
    </>
  );
}

function Carregando() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}
