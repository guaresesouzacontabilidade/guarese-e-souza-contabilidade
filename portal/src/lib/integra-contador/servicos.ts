/**
 * Integra Contador (Serpro) — montagem dos pedidos e leitura das respostas.
 * Documentação oficial: apicenter.estaleiro.serpro.gov.br (api-integra-contador).
 *
 *  - Autenticação: POST https://autenticacao.sapi.serpro.gov.br/authenticate,
 *    Basic (Consumer Key:Consumer Secret), "Role-Type: TERCEIROS",
 *    grant_type=client_credentials, com o certificado e-CNPJ do escritório
 *    na conexão. Devolve access_token e jwt_token.
 *  - Serviços: POST https://gateway.apiserpro.serpro.gov.br/integra-contador/v1/Emitir
 *    com Bearer access_token e o cabeçalho jwt_token.
 *  - PGDAS-D "Gerar DAS" (GERARDAS12, versão 1.0): periodoApuracao AAAAMM e
 *    dataConsolidacao AAAAMMDD (o DAS sai com multa e juros até essa data).
 *    Exige procuração eletrônica do cliente ao escritório (código 00146).
 */

export const URL_AUTENTICACAO = "https://autenticacao.sapi.serpro.gov.br/authenticate";
export const URL_EMITIR = "https://gateway.apiserpro.serpro.gov.br/integra-contador/v1/Emitir";

export interface Tokens {
  accessToken: string;
  jwtToken: string;
  expiraEm: number;
}

export function cabecalhosAutenticacao(consumerKey: string, consumerSecret: string): Record<string, string> {
  return {
    Authorization: `Basic ${Buffer.from(`${consumerKey}:${consumerSecret}`).toString("base64")}`,
    "Role-Type": "TERCEIROS",
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
}

export function lerTokens(corpo: string, agora = Date.now()): Tokens {
  let j: { access_token?: unknown; jwt_token?: unknown; expires_in?: unknown };
  try {
    j = JSON.parse(corpo);
  } catch {
    throw new Error("O Serpro respondeu num formato inesperado na autenticação.");
  }
  if (typeof j.access_token !== "string" || typeof j.jwt_token !== "string") throw new Error("O Serpro não devolveu as chaves de acesso (confira a Consumer Key e a Consumer Secret).");
  const segundos = typeof j.expires_in === "number" ? j.expires_in : Number(j.expires_in) || 1800;
  return { accessToken: j.access_token, jwtToken: j.jwt_token, expiraEm: agora + Math.max(60, segundos - 60) * 1000 };
}

const so = (v: string) => v.replace(/\D/g, "");

export function pedidoGerarDas(d: { escritorioCnpj: string; contribuinte: string; competencia: string; dataConsolidacao: string }) {
  const contribuinte = so(d.contribuinte);
  return {
    contratante: { numero: so(d.escritorioCnpj), tipo: 2 },
    autorPedidoDados: { numero: so(d.escritorioCnpj), tipo: 2 },
    contribuinte: { numero: contribuinte, tipo: contribuinte.length === 11 ? 1 : 2 },
    pedidoDados: {
      idSistema: "PGDASD",
      idServico: "GERARDAS12",
      versaoSistema: "1.0",
      dados: JSON.stringify({ periodoApuracao: d.competencia.slice(0, 7).replace("-", ""), dataConsolidacao: d.dataConsolidacao.replace(/-/g, "") }),
    },
  };
}

export interface DasGerado {
  pdf: Buffer;
  numeroDocumento: string | null;
  vencimento: string | null;
  principal: number | null;
  multa: number | null;
  juros: number | null;
  total: number | null;
}

const data8 = (v: unknown) => (typeof v === "string" && /^\d{8}$/.test(v) ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` : null);
const numero = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : null);

/** Mensagens do Serpro em uma linha (para mostrar à equipe). */
export function mensagensSerpro(j: { mensagens?: unknown }): string {
  const lista = Array.isArray(j.mensagens) ? j.mensagens : [];
  return lista
    .map((m) => (m && typeof m === "object" ? `${(m as { codigo?: string }).codigo ?? ""} ${(m as { texto?: string }).texto ?? ""}`.trim() : ""))
    .filter(Boolean)
    .join(" · ")
    .slice(0, 400);
}

/** Lê a resposta do "Gerar DAS": o PDF e os valores (principal, multa, juros, total). */
export function lerDasGerado(corpo: string): DasGerado {
  let j: { status?: unknown; mensagens?: unknown; dados?: unknown };
  try {
    j = JSON.parse(corpo);
  } catch {
    throw new Error("O Serpro respondeu num formato inesperado ao gerar o DAS.");
  }
  let dados: unknown = j.dados;
  if (typeof dados === "string") {
    try {
      dados = JSON.parse(dados);
    } catch {
      dados = null;
    }
  }
  const das = (Array.isArray(dados) ? dados[0] : dados) as { pdf?: unknown; detalhamento?: unknown } | null;
  if (!das || typeof das.pdf !== "string" || !das.pdf) {
    const msg = mensagensSerpro(j);
    throw new Error(msg ? `O Serpro não gerou o DAS: ${msg}` : "O Serpro não devolveu o PDF do DAS.");
  }
  const det = (Array.isArray(das.detalhamento) ? das.detalhamento[0] : das.detalhamento) as
    | { numeroDocumento?: unknown; dataVencimento?: unknown; valores?: { principal?: unknown; multa?: unknown; juros?: unknown; total?: unknown } }
    | undefined;
  const pdf = Buffer.from(das.pdf, "base64");
  if (pdf.subarray(0, 4).toString("latin1") !== "%PDF") throw new Error("O arquivo devolvido pelo Serpro não é um PDF.");
  return {
    pdf,
    numeroDocumento: typeof det?.numeroDocumento === "string" ? det.numeroDocumento : null,
    vencimento: data8(det?.dataVencimento),
    principal: numero(det?.valores?.principal),
    multa: numero(det?.valores?.multa),
    juros: numero(det?.valores?.juros),
    total: numero(det?.valores?.total),
  };
}
