/**
 * Sessão parada: depois de 8 horas sem nenhum uso do portal, a sessão termina
 * (a não ser no aparelho que o cliente marcou "Manter conectado").
 *
 * O token de acesso é renovado a cada uso (no máximo de hora em hora); o
 * momento em que ele foi emitido (iat) mostra há quanto tempo o portal não é
 * usado. A leitura aqui NÃO confere a assinatura: serve só para ENCERRAR
 * sessões paradas (nunca para liberar acesso) — o token é conferido de verdade
 * logo depois, pelo provedor de autenticação.
 */

export const LIMITE_SEM_USO_SEGUNDOS = 8 * 60 * 60;

/** Cookie (só do servidor) que evita conferir o "manter conectado" a cada página. */
export const COOKIE_LEMBRADO_CONFERIDO = "portal_lembrado_conferido";
export const LEMBRADO_CONFERIDO_SEGUNDOS = 12 * 60 * 60;

const COOKIE_SESSAO = /^sb-.+-auth-token(?:\.(\d+))?$/;

function decodificarBase64Url(texto: string): string {
  return Buffer.from(texto, "base64url").toString("utf8");
}

/** Momento (segundos desde 1970) em que o token de acesso da sessão foi emitido, ou nulo. */
export function emissaoDoToken(cookies: { name: string; value: string }[]): number | null {
  try {
    const partes = cookies
      .map((c) => ({ c, m: COOKIE_SESSAO.exec(c.name) }))
      .filter((x): x is { c: { name: string; value: string }; m: RegExpExecArray } => x.m !== null);
    if (!partes.length) return null;
    // O cookie pode vir inteiro ou dividido em pedaços (.0, .1, ...)
    const base = partes[0].c.name.replace(/\.\d+$/, "");
    const doMesmo = partes.filter((x) => x.c.name.replace(/\.\d+$/, "") === base);
    const inteiro = doMesmo.find((x) => x.m[1] === undefined);
    let valor = inteiro
      ? inteiro.c.value
      : doMesmo
          .sort((x, y) => Number(x.m[1]) - Number(y.m[1]))
          .map((x) => x.c.value)
          .join("");
    if (valor.startsWith("base64-")) valor = decodificarBase64Url(valor.slice("base64-".length));
    const sessao = JSON.parse(valor) as { access_token?: unknown } | unknown[];
    const token = Array.isArray(sessao) ? sessao[0] : sessao?.access_token;
    if (typeof token !== "string") return null;
    const carga = JSON.parse(decodificarBase64Url(token.split(".")[1] ?? "")) as { iat?: unknown };
    return typeof carga.iat === "number" && Number.isFinite(carga.iat) ? carga.iat : null;
  } catch {
    return null;
  }
}

/** A sessão está parada há mais tempo que o limite? */
export function sessaoParada(emitidoEm: number | null, agoraMs = Date.now()): boolean {
  if (emitidoEm == null) return false;
  return agoraMs / 1000 - emitidoEm > LIMITE_SEM_USO_SEGUNDOS;
}
