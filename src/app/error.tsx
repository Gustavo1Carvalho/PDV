"use client";

import { TelaErro } from "@/components/shared/tela-erro";

/** Erro fora das telas do sistema (entrar, convite, administrador). */
export default function Erro({ error, retry }: { error: unknown; retry: () => void }) {
  return <TelaErro error={error} retry={retry} saida={{ href: "/", texto: "Voltar ao início" }} />;
}
