/**
 * AverbePorto: averbação eletrônica do seguro de carga da Porto Seguro, pela
 * API REST descrita no "Manual de Integração AverbePorto" (Porto Seguro).
 *
 *  - login com a Credencial de API (gerada pelo segurado no site do
 *    AverbePorto, em Cadastro do Usuário; não é a senha de acesso web);
 *  - envio do XML do CT-e (multipart), com o cookie de sessão portal[ses];
 *  - consulta do "Número de Averbação ANTT" pela chave do documento.
 *
 * O ambiente (teste ou produção) é definido pela credencial, não pelo
 * endereço. Nada é simulado: sem credencial, as chamadas não acontecem.
 */
export const URL_AVERBEPORTO = "https://apis.averbeporto.com.br/php/conn.php";
/** O manual pede um user-agent "Mozilla/5.0 Sistema Nome/1.0" para o proxy não bloquear. */
const AGENTE = "Mozilla/5.0 Sistema CatarinenseTech/1.0";

export class ErroAverbacao extends Error {
  constructor(
    mensagem: string,
    readonly codigo: string,
  ) {
    super(mensagem);
  }
}

interface Opcoes {
  url?: string;
  buscar?: typeof fetch;
}

async function chamar(o: Opcoes, corpo: URLSearchParams | FormData, sessao?: string): Promise<{ json: Record<string, unknown>; resposta: Response }> {
  const buscar = o.buscar ?? fetch;
  let resposta: Response;
  try {
    resposta = await buscar(o.url ?? URL_AVERBEPORTO, {
      method: "POST",
      headers: { "User-Agent": AGENTE, Accept: "application/json", ...(sessao ? { Cookie: `portal[ses]=${sessao}` } : {}) },
      body: corpo,
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    throw new ErroAverbacao("Não foi possível falar com o AverbePorto. Tente de novo em alguns minutos.", "rede");
  }
  const texto = await resposta.text();
  if (resposta.status === 403) throw new ErroAverbacao("O AverbePorto bloqueou o acesso (HTTP 403).", "bloqueado");
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(texto) as Record<string, unknown>;
  } catch {
    throw new ErroAverbacao(`O AverbePorto devolveu uma resposta que não deu para ler (HTTP ${resposta.status}).`, "resposta");
  }
  const erro = json.error as { code?: unknown; msg?: unknown } | undefined;
  if (erro && !Array.isArray(erro)) {
    const codigo = String(erro.code ?? "");
    if (codigo === "02") throw new ErroAverbacao("O AverbePorto bloqueou o usuário por excesso de tentativas. Entre no site www.averbeporto.com.br, faça o login e resolva a verificação para liberar.", "captcha");
    if (codigo === "01") throw new ErroAverbacao("O AverbePorto não aceitou o acesso (sessão ou credencial ausente).", "login");
    if (json.success !== 1) throw new ErroAverbacao(`O AverbePorto respondeu com erro${erro.msg ? `: ${String(erro.msg)}` : ""}.`, "erro");
  }
  if (json.logout === 1) throw new ErroAverbacao("Usuário ou senha da credencial de API do AverbePorto inválidos (use a Credencial de API, não a senha do site).", "credencial");
  return { json, resposta };
}

/** Entra com a credencial de API e devolve a sessão (cookie portal[ses], válida por até uma semana). */
export async function entrarAverbePorto(usuario: string, senha: string, o: Opcoes = {}): Promise<{ sessao: string; nome: string | null }> {
  const { json, resposta } = await chamar(o, new URLSearchParams({ mod: "login", comp: "5", user: usuario, pass: senha }));
  const c = json.C as { userName?: string; name?: string } | undefined;
  if (!c?.userName) throw new ErroAverbacao("O AverbePorto não confirmou o login.", "login");
  const cookies = typeof resposta.headers.getSetCookie === "function" ? resposta.headers.getSetCookie() : [resposta.headers.get("set-cookie") ?? ""];
  const sessao = cookies.map((x) => /portal(?:\[|%5B)ses(?:\]|%5D)=([^;,\s]+)/i.exec(x)?.[1]).find(Boolean) ?? (typeof json.ses === "string" ? json.ses : null);
  if (!sessao) throw new ErroAverbacao("O AverbePorto aceitou o login, mas não devolveu a sessão.", "sessao");
  return { sessao, nome: c.name ?? c.userName };
}

export type ResultadoEnvio = { situacao: "processado" | "duplicado"; protocolo: string | null } | { situacao: "rejeitado" | "negado"; motivo: string };

/** Envia o XML (CT-e autorizado, com o protocolo) para averbar. */
export async function enviarXmlAverbePorto(sessao: string, xml: string, nomeArquivo: string, o: Opcoes = {}): Promise<ResultadoEnvio> {
  const f = new FormData();
  f.set("comp", "5");
  f.set("mod", "Upload");
  f.set("path", "eguarda/php/");
  f.set("recipient", "");
  f.set("v", "2");
  f.set("file", new Blob([xml], { type: "application/xml" }), nomeArquivo);
  const { json } = await chamar(o, f, sessao);
  const s = (Array.isArray(json.S) ? json.S[0] : json.S) as Record<string, unknown> | undefined;
  const n = (k: string) => Number(s?.[k] ?? 0);
  const prot = Array.isArray(json.prot) ? json.prot[0] : json.prot;
  const protocolo = prot == null || prot === "" ? null : String(prot);
  if (n("P") > 0) return { situacao: "processado", protocolo };
  if (n("D") > 0) return { situacao: "duplicado", protocolo };
  const erro = (Array.isArray(json.error) ? json.error[0] : json.error) as { msg?: unknown } | undefined;
  const motivo = erro?.msg ? String(erro.msg) : "sem detalhes";
  return n("N") > 0 ? { situacao: "negado", motivo } : { situacao: "rejeitado", motivo };
}

/** Número de Averbação ANTT de cada chave de documento (o que vai no MDF-e). */
export async function consultarAverbacoes(sessao: string, chaves: string[], o: Opcoes = {}): Promise<Map<string, string>> {
  const p = new URLSearchParams({ comp: "5", mod: "Protocolo", path: "atwe/php/" });
  for (const c of chaves) p.append("chave[]", c);
  const { json } = await chamar(o, p, sessao);
  const mapa = new Map<string, string>();
  for (const x of (Array.isArray(json.S) ? json.S : []) as { chave?: unknown; protocolo?: unknown }[]) {
    if (x?.chave && x.protocolo) mapa.set(String(x.chave), String(x.protocolo));
  }
  return mapa;
}
