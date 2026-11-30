import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { publicEnv, supabaseConfigurado } from "@/lib/env";

/** Rotas que exigem login (checagem otimista; a autorização real é no servidor e no RLS). */
const PROTEGIDAS = ["/painel", "/vender", "/caixa", "/vendas", "/produtos", "/clientes", "/relatorios", "/configuracoes", "/onboarding", "/redefinir-senha"];
/** Telas de quem ainda não entrou: logado vai direto para o app. */
const SO_DESLOGADO = ["/entrar", "/cadastrar"];

const comeca = (path: string, rotas: string[]) => rotas.some((r) => path === r || path.startsWith(`${r}/`));

/**
 * Renova a sessão do Supabase a cada requisição (grava os cookies novos na
 * resposta) e redireciona de forma otimista quem não está logado.
 */
export async function atualizarSessao(request: NextRequest) {
  if (!supabaseConfigurado()) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const env = publicEnv();
  const supabase = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(lista, headers) {
        for (const { name, value } of lista) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of lista) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers)) response.headers.set(k, v);
      },
    },
  });

  // Não coloque código entre a criação do cliente e getClaims(): é aqui que a sessão é renovada.
  const { data } = await supabase.auth.getClaims();
  const logado = Boolean(data?.claims?.sub);
  const path = request.nextUrl.pathname;

  const redirecionar = (destino: string, params?: Record<string, string>) => {
    const url = request.nextUrl.clone();
    url.pathname = destino;
    url.search = "";
    for (const [k, v] of Object.entries(params ?? {})) url.searchParams.set(k, v);
    const r = NextResponse.redirect(url);
    // Preserva os cookies de sessão renovados.
    for (const c of response.cookies.getAll()) r.cookies.set(c);
    return r;
  };

  if (!logado && comeca(path, PROTEGIDAS)) return redirecionar("/entrar", { next: path });
  if (logado && comeca(path, SO_DESLOGADO)) return redirecionar("/painel");

  return response;
}
