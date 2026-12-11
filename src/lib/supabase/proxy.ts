import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { publicEnv, supabaseConfigurado } from "@/lib/env";
import { fetchResiliente } from "./fetch-resiliente";

/** Rotas que exigem login (checagem otimista; a autorização real é no servidor e no RLS). */
const PROTEGIDAS = ["/painel", "/vender", "/caixa", "/vendas", "/produtos", "/clientes", "/relatorios", "/configuracoes", "/onboarding", "/redefinir-senha"];
/** Telas de quem ainda não entrou: logado vai direto para o app. */
const SO_DESLOGADO = ["/entrar", "/cadastrar"];

const comeca = (path: string, rotas: string[]) => rotas.some((r) => path === r || path.startsWith(`${r}/`));

const MANUTENCAO = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Balcão PDV · em manutenção</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;line-height:1.5"><h1 style="font-size:1.5rem">Balcão PDV em manutenção</h1><p>Estamos ajustando o sistema. Tente de novo em alguns minutos.</p></body></html>`;

/**
 * Sem as variáveis do Supabase no servidor: no site publicado BLOQUEIA tudo
 * (página de manutenção, 503) — nunca deixa abrir as telas sem conferir o
 * login. No computador de quem programa deixa passar, para a tela explicar o
 * que falta no .env.local.
 */
export function semConfiguracao(request: NextRequest, ambiente: string | undefined = process.env.NODE_ENV) {
  if (ambiente !== "production") return NextResponse.next({ request });
  console.error("[proxy] Variáveis do Supabase ausentes no servidor (confira as variáveis do Netlify e publique de novo). Site em manutenção.");
  return new NextResponse(MANUTENCAO, {
    status: 503,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "300" },
  });
}

/**
 * Renova a sessão do Supabase a cada requisição (grava os cookies novos na
 * resposta) e redireciona de forma otimista quem não está logado.
 */
export async function atualizarSessao(request: NextRequest) {
  if (!supabaseConfigurado()) return semConfiguracao(request);

  let response = NextResponse.next({ request });
  const env = publicEnv();
  const supabase = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    global: { fetch: fetchResiliente() },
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
