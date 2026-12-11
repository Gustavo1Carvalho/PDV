"use client";

import { TelaErro } from "@/components/shared/tela-erro";

/** Erro numa tela do sistema: aparece dentro do menu, que continua funcionando. */
export default function ErroDoSistema({ error, retry }: { error: unknown; retry: () => void }) {
  return <TelaErro error={error} retry={retry} />;
}
