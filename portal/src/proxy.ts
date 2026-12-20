import { createServerClient } from "@supabase/ssr";
import { COOKIE_ABERTURA } from "@/lib/marca/abertura";
import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_PRESENCA, PRESENCA_SEGUNDOS } from "@/lib/auth/presenca";
import { COOKIE_LEMBRADO_CONFERIDO, LEMBRADO_CONFERIDO_SEGUNDOS, emissaoDoToken, sessaoParada } from "@/lib/auth/ociosidade";

/**
 * Proxy (antigo middleware):
 *  1. renova a sessão do Supabase e grava os cookies atualizados;
 *  2. protege as rotas privadas (sem sessão → /login; 2FA pendente → /mfa);
 *  3. encerra a sessão quando o portal foi fechado (nenhuma aba renovou o
 *     sinal de "portal aberto" — veja lib/auth/presenca) antes de mostrar
 *     qualquer página — ou, se a pessoa confirmou o código e pediu para não
 *     ser perguntada de novo no dia, TRAVA a sessão até ela digitar a senha;
 *     no aparelho que o cliente marcou "Manter conectado", a sessão continua;
 *  4. encerra a sessão parada há mais de 8 horas (menos no aparelho mantido);
 *  5. aplica cabeçalhos de segurança e a política de conteúdo (CSP) com nonce.
 * A autorização efetiva acontece no servidor (ações) e no banco (RLS).
 */

const ROTAS_PUBLICAS = [
  "/login",
  "/recuperar-senha",
  "/auth/",
  "/privacidade",
  "/termos",
  "/api/cron/",
  "/api/saude",
  // Link de pagamento enviado ao cliente (endereço com código aleatório, sem login)
  "/pagar/",
  // Aviso de pagamento do banco (endereço com código secreto; o pagamento é conferido no banco)
  "/api/pix/",
  // Acompanhamento da ordem de serviço pelo cliente (QR Code com código aleatório, sem login)
  "/acompanhar/",
  // Confirmação do atendimento pelo paciente da clínica (link do WhatsApp com código aleatório, sem login)
  "/confirmar/",
  // Orçamento da loja enviado ao cliente (link do WhatsApp com código aleatório, sem login)
  "/orcamento/",
];

const ROTAS_SEM_EXIGENCIA_MFA = ["/mfa", "/auth/sair", "/auth/confirm", "/definir-senha", "/redefinir-senha", "/desbloquear"];

/** Rotas que não dependem do sinal de "portal aberto" (a própria saída e as rotinas do servidor). */
const ROTAS_SEM_PRESENCA = ["/auth/sair", "/api/cron/", "/api/saude", "/desbloquear", "/pagar/", "/api/pix/", "/acompanhar/", "/confirmar/", "/orcamento/"];

function rotaPublica(caminho: string) {
  return caminho === "/" ? false : ROTAS_PUBLICAS.some((r) => caminho === r || caminho.startsWith(r));
}

function montarCsp(nonce: string) {
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  let supabaseWs = "";
  try {
    const u = new URL(supabase);
    supabaseWs = `${u.protocol === "https:" ? "wss" : "ws"}://${u.host}`;
  } catch {
    // URL ausente em build sem variáveis
  }
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Estilos inline são usados por componentes acessíveis e gráficos (atributos style).
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${supabase}`,
    "font-src 'self' data:",
    `connect-src 'self' ${supabase} ${supabaseWs}`,
    `frame-src 'self' blob: ${supabase}`,
    `media-src 'self' blob: ${supabase}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    dev ? "" : "upgrade-insecure-requests",
  ]
    .filter(Boolean)
    .join("; ");
}

export async function proxy(request: NextRequest) {
  const caminho = request.nextUrl.pathname;
  const ehApi = caminho.startsWith("/api/");
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = montarCsp(nonce);

  const cabecalhosRequisicao = new Headers(request.headers);
  cabecalhosRequisicao.set("x-nonce", nonce);
  cabecalhosRequisicao.set("x-caminho", caminho);

  let resposta = NextResponse.next({ request: { headers: cabecalhosRequisicao } });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  let logado = false;
  let precisaMfa = false;
  // Lido antes da renovação do token: há quanto tempo o portal não é usado
  const parada = sessaoParada(emissaoDoToken(request.cookies.getAll()));
  let supabase: ReturnType<typeof createServerClient> | null = null;

  if (url && chave) {
    supabase = createServerClient(url, chave, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesParaGravar, cabecalhos) {
          for (const { name, value } of cookiesParaGravar) request.cookies.set(name, value);
          resposta = NextResponse.next({ request: { headers: cabecalhosRequisicao } });
          for (const { name, value, options } of cookiesParaGravar) resposta.cookies.set(name, value, options);
          if (cabecalhos) {
            for (const [k, v] of Object.entries(cabecalhos)) resposta.headers.set(k, v);
          }
        },
      },
    });

    // Valida o token (e renova a sessão quando necessário).
    const { data } = await supabase.auth.getClaims();
    logado = Boolean(data?.claims?.sub);
    if (logado) {
      const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      precisaMfa = nivel?.nextLevel === "aal2" && nivel.currentLevel !== "aal2";
    }
  }

  const redirecionar = (destino: string, params?: Record<string, string>) => {
    const alvo = request.nextUrl.clone();
    alvo.pathname = destino;
    alvo.search = "";
    for (const [k, v] of Object.entries(params ?? {})) alvo.searchParams.set(k, v);
    const r = NextResponse.redirect(alvo);
    // preserva cookies de sessão renovados
    for (const c of resposta.cookies.getAll()) r.cookies.set(c);
    return r;
  };

  const seguro = process.env.NODE_ENV === "production";
  // "Manter conectado" conferido (e renovado) há pouco: não precisa perguntar ao banco a cada página
  const marcarConferido = () =>
    resposta.cookies.set(COOKIE_LEMBRADO_CONFERIDO, "1", { maxAge: LEMBRADO_CONFERIDO_SEGUNDOS, path: "/", sameSite: "lax", secure: seguro, httpOnly: true });
  const encerrarParada = async () => {
    if (!ehApi) return aplicarCabecalhos(redirecionar("/auth/sair", { motivo: "parado" }), csp);
    await supabase?.auth.signOut({ scope: "local" });
    const negado = NextResponse.json({ erro: "Sessão encerrada depois de 8 horas sem uso. Entre novamente." }, { status: 401 });
    for (const c of resposta.cookies.getAll()) negado.cookies.set(c);
    return aplicarCabecalhos(negado, null);
  };
  const encerrarFechado = async (travada: boolean) => {
    if (!ehApi) {
      return aplicarCabecalhos(
        travada ? redirecionar("/desbloquear", { proximo: caminho + request.nextUrl.search }) : redirecionar("/auth/sair", { motivo: "fechado" }),
        csp,
      );
    }
    if (!travada) await supabase?.auth.signOut({ scope: "local" });
    const negado = NextResponse.json(
      { erro: travada ? "Sessão travada: o portal foi fechado. Digite a senha para continuar." : "Sessão encerrada: o portal foi fechado. Entre novamente." },
      { status: 401 },
    );
    for (const c of resposta.cookies.getAll()) negado.cookies.set(c);
    return aplicarCabecalhos(negado, null);
  };
  const comPresenca = Boolean(request.cookies.get(COOKIE_PRESENCA)?.value);
  const rotaComPresenca = !ROTAS_SEM_PRESENCA.some((r) => caminho.startsWith(r));

  // Portal fechado: nenhuma aba aberta renovou o sinal. Antes de mostrar qualquer coisa: no aparelho
  // mantido conectado, segue (e renova os 30 dias); senão trava a sessão mantida no dia (volta com a
  // senha, sem o código) ou encerra a sessão.
  if (logado && !comPresenca && rotaComPresenca) {
    const { data: situacao } = (await supabase?.rpc("sessao_portal_fechado")) ?? { data: null };
    if (situacao === "lembrada") {
      // Reabre o portal sem senha; a própria aba passa a renovar o sinal (cookie sem HttpOnly)
      resposta.cookies.set(COOKIE_PRESENCA, "1", { maxAge: PRESENCA_SEGUNDOS, path: "/", sameSite: "lax", secure: seguro, httpOnly: false });
      marcarConferido();
    } else {
      return await encerrarFechado(situacao === "bloqueada");
    }
  } else if (logado && rotaComPresenca && (parada || !request.cookies.get(COOKIE_LEMBRADO_CONFERIDO)?.value)) {
    // Uma vez a cada 12 horas (ou depois de 8 horas parado): o aparelho continua mantido conectado?
    const { data: lembrada } = (await supabase?.rpc("sessao_lembrada")) ?? { data: null };
    if (parada && lembrada !== true) return await encerrarParada();
    marcarConferido();
  }

  if (!ehApi) {
    if (!logado && !rotaPublica(caminho)) {
      return aplicarCabecalhos(
        redirecionar("/login", caminho !== "/" ? { proximo: caminho + request.nextUrl.search } : undefined),
        csp,
      );
    }
    if (logado && precisaMfa && !ROTAS_SEM_EXIGENCIA_MFA.some((r) => caminho.startsWith(r)) && !rotaPublica(caminho)) {
      return aplicarCabecalhos(redirecionar("/mfa", { proximo: caminho }), csp);
    }
    if (logado && !precisaMfa && (caminho === "/login" || caminho === "/")) {
      return aplicarCabecalhos(redirecionar("/painel"), csp);
    }
  }

  // Aplicativo instalado aberto pelo ícone: mostra a abertura da marca uma vez
  if (logado && caminho === "/painel" && request.nextUrl.searchParams.get("origem") === "app") {
    resposta.cookies.set(COOKIE_ABERTURA, "1", { maxAge: 60, path: "/", sameSite: "lax", secure: seguro });
  }

  return aplicarCabecalhos(resposta, ehApi ? null : csp);
}

function aplicarCabecalhos(resposta: NextResponse, csp: string | null) {
  if (csp) resposta.headers.set("Content-Security-Policy", csp);
  resposta.headers.set("X-Content-Type-Options", "nosniff");
  resposta.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  resposta.headers.set("X-Frame-Options", "DENY");
  resposta.headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=(), payment=()");
  if (process.env.NODE_ENV === "production") {
    resposta.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
  return resposta;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|apple-touch-icon|marca/|manifest.webmanifest|sw.js|offline.html|robots.txt).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
