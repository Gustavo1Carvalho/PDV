import { modeloPlanilha } from "./importacao";

/** Baixa o modelo de planilha de produtos do segmento (no navegador). */
export function baixarModeloPlanilha(segmento: "comercio" | "posto" | "distribuidora") {
  const blob = new Blob([modeloPlanilha(segmento)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "modelo-produtos-balcao.csv";
  a.click();
  URL.revokeObjectURL(url);
}
