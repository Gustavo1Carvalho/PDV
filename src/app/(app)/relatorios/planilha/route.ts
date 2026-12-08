import { NextResponse, type NextRequest } from "next/server";
import { mesDaUrl, planilhaCsv } from "@/features/relatorios/mes";
import { getVendasDoMes } from "@/features/relatorios/queries";
import { getContexto, temPapel } from "@/lib/auth";
import { diaSP } from "@/lib/format";

/** Nome de arquivo sem acento nem espaço: "Posto Rota Sul" → "posto-rota-sul". */
const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Planilha (CSV) com todas as vendas do mês: /relatorios/planilha?mes=2026-11 */
export async function GET(request: NextRequest) {
  const { loja } = await getContexto();
  if (!loja || !temPapel(loja.papel, "gerente")) {
    return new NextResponse("Só gerente ou dono baixa a planilha de vendas.", { status: 403 });
  }
  const mes = mesDaUrl(request.nextUrl.searchParams.get("mes"), diaSP().slice(0, 7));
  const vendas = await getVendasDoMes(loja.id, mes);
  return new NextResponse(planilhaCsv(vendas), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="vendas-${mes}-${slug(loja.nome) || "loja"}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
