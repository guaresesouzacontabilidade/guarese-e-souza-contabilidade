import { gzipSync } from "node:zlib";
import { XMLParser } from "fast-xml-parser";
import { requisitar, ErroConexao, type Credencial } from "@/lib/notas-automaticas/transporte";
import type { AmbienteMdfe } from "./tipos";

/**
 * Serviços do MDF-e 3.00 no autorizador único do MDF-e (SEFAZ Virtual do RS,
 * para todos os estados), SOAP 1.2 com o certificado A1 da empresa na conexão,
 * conforme o MOC 3.00b (Visão Geral) e a relação de serviços do Portal do MDF-e:
 *  - MDFeRecepcaoSinc (mdfeRecepcao): um MDF-e por vez, resposta imediata; o
 *    XML vai compactado (GZip) e em Base64 dentro do mdfeDadosMsg;
 *  - MDFeConsulta (mdfeConsultaMDF): situação pela chave (100 autorizado, 101
 *    cancelado, 132 encerrado), com os eventos;
 *  - MDFeStatusServico (mdfeStatusServicoMDF): se o serviço está no ar (107);
 *  - MDFeRecepcaoEvento (mdfeRecepcaoEvento): encerramento, cancelamento e
 *    inclusão de condutor, um evento por vez;
 *  - MDFeConsNaoEnc (mdfeConsNaoEnc): MDF-e ainda não encerrados do emitente
 *    (111 encontrou; 112 não há).
 * O cabeçalho SOAP (mdfeCabecMsg) foi descontinuado no MOC 3.00b: não vai.
 */

export const NS_MDFE = "http://www.portalfiscal.inf.br/mdfe";
export const VERSAO_MDFE = "3.00";

export type ServicoMdfe = "recepcao" | "consulta" | "status" | "evento" | "naoEncerrados";

const SERVICOS: Record<ServicoMdfe, { wsdl: string; acao: string }> = {
  recepcao: { wsdl: "MDFeRecepcaoSinc", acao: "mdfeRecepcao" },
  consulta: { wsdl: "MDFeConsulta", acao: "mdfeConsultaMDF" },
  status: { wsdl: "MDFeStatusServico", acao: "mdfeStatusServicoMDF" },
  evento: { wsdl: "MDFeRecepcaoEvento", acao: "mdfeRecepcaoEvento" },
  naoEncerrados: { wsdl: "MDFeConsNaoEnc", acao: "mdfeConsNaoEnc" },
};

export const AUTORIZADOR_MDFE = {
  nome: "SEFAZ Virtual do RS (SVRS), autorizador do MDF-e",
  producao: "mdfe.svrs.rs.gov.br",
  homologacao: "mdfe-homologacao.svrs.rs.gov.br",
  /** Consulta pública pelo QR Code (MOC 3.00b, anexo do DAMDFE) */
  qrCode: "https://dfe-portal.svrs.rs.gov.br/mdfe/qrCode",
};

export function urlServicoMdfe(ambiente: AmbienteMdfe, servico: ServicoMdfe): string {
  const s = SERVICOS[servico].wsdl;
  return `https://${AUTORIZADOR_MDFE[ambiente]}/ws/${s}/${s}.asmx`;
}

export interface ConexaoSefazMdfe {
  ambiente: AmbienteMdfe;
  credencial: Credencial;
  /** Só nos testes automáticos: servidor local no lugar do autorizador */
  base?: string;
  ca?: string[];
}

function envelope(servico: ServicoMdfe, corpo: string) {
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">' +
    `<soap12:Body><mdfeDadosMsg xmlns="http://www.portalfiscal.inf.br/mdfe/wsdl/${SERVICOS[servico].wsdl}">${corpo}</mdfeDadosMsg></soap12:Body></soap12:Envelope>`
  );
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (nome) => ["protMDFe", "procEventoMDFe", "infMDFe"].includes(nome),
});

type No = Record<string, unknown>;

function lerXml(xml: string): No {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Resposta com DOCTYPE/ENTITY recusada.");
  return parser.parse(xml) as No;
}

function achar(no: unknown, nome: string): No | null {
  if (!no || typeof no !== "object") return null;
  if (Array.isArray(no)) {
    for (const x of no) {
      const r = achar(x, nome);
      if (r) return r;
    }
    return null;
  }
  const o = no as No;
  if (nome in o) {
    const v = o[nome];
    return (Array.isArray(v) ? v[0] : v) as No;
  }
  for (const v of Object.values(o)) {
    const r = achar(v, nome);
    if (r) return r;
  }
  return null;
}

function texto(no: No | null | undefined, campo: string): string | null {
  const v = no?.[campo];
  if (v == null) return null;
  if (typeof v === "object") return String((v as No)["#text"] ?? "") || null;
  return String(v);
}

/** Trechos XML brutos (protMDFe, retEventoMDFe, procEventoMDFe) da resposta, sem prefixo nem o namespace padrão do MDF-e. */
export function trechosMdfe(xml: string, nome: string): string[] {
  const re = new RegExp(`<(?:\\w+:)?${nome}\\b[\\s\\S]*?</(?:\\w+:)?${nome}>`, "g");
  return [...xml.matchAll(re)].map((m) => {
    let t = m[0].replace(new RegExp(`^<\\w+:${nome}\\b`), `<${nome}`).replace(new RegExp(`</\\w+:${nome}>$`), `</${nome}>`);
    // Dentro do mdfeProc/procEventoMDFe o namespace padrão já é o do MDF-e
    t = t.replace(new RegExp(`^<${nome}([^>]*?)\\s+xmlns="${NS_MDFE.replace(/[.]/g, "\\.")}"`), `<${nome}$1`);
    return t;
  });
}

async function chamar(c: ConexaoSefazMdfe, servico: ServicoMdfe, corpo: string, tempoLimiteMs = 60_000): Promise<string> {
  const url = c.base ? `${c.base}/${servico}` : urlServicoMdfe(c.ambiente, servico);
  const { wsdl, acao } = SERVICOS[servico];
  const r = await requisitar(url, {
    metodo: "POST",
    credencial: c.credencial,
    corpo: envelope(servico, corpo),
    cabecalhos: { "Content-Type": `application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/mdfe/wsdl/${wsdl}/${acao}"` },
    tempoLimiteMs,
    ca: c.ca,
    icpBrasil: !c.base,
  });
  if (r.status === 403 || r.status === 495 || r.status === 496) {
    throw new ErroConexao("O autorizador do MDF-e recusou o certificado digital da empresa (confira se o certificado é o da empresa e está válido).", "certificado");
  }
  if (r.status >= 500 && !/<(\w+:)?ret\w+/.test(r.corpo)) {
    const motivo = /<(?:\w+:)?(?:Text|faultstring)[^>]*>([^<]{1,300})</.exec(r.corpo)?.[1];
    throw new ErroConexao(`O autorizador do MDF-e respondeu com erro (HTTP ${r.status})${motivo ? `: ${motivo}` : ""}.`, `http_${r.status}`);
  }
  if (r.status !== 200 && !/<(\w+:)?ret\w+/.test(r.corpo)) throw new ErroConexao(`Resposta inesperada do autorizador do MDF-e (HTTP ${r.status}).`, `http_${r.status}`);
  return r.corpo;
}

const tpAmb = (a: AmbienteMdfe) => (a === "producao" ? 1 : 2);

// -----------------------------------------------------------------------------
// Autorização
// -----------------------------------------------------------------------------

export interface ProtocoloMdfe {
  chave: string;
  cStat: string;
  xMotivo: string;
  protocolo: string | null;
  recebidaEm: string | null;
  /** protMDFe bruto, para o mdfeProc */
  xml: string | null;
}

/** 100 autorizado o uso do MDF-e. */
export const MDFE_AUTORIZADO = new Set(["100"]);
/** Duplicidade: o MDF-e (ou outro com o mesmo número) já existe no autorizador. */
export const MDFE_DUPLICIDADE = new Set(["204", "539"]);
/** MDF-e não encerrado bloqueando a emissão (mesma placa, emitente há mais de 30 dias, 5 dias ou sentido oposto). */
export const MDFE_NAO_ENCERRADO = new Set(["611", "686", "462", "662"]);

function lerProtocolos(resposta: string): ProtocoloMdfe[] {
  return trechosMdfe(resposta, "protMDFe").map((x) => {
    const inf = achar(lerXml(x), "infProt");
    return {
      chave: texto(inf, "chMDFe") ?? "",
      cStat: texto(inf, "cStat") ?? "",
      xMotivo: texto(inf, "xMotivo") ?? "",
      protocolo: texto(inf, "nProt"),
      recebidaEm: texto(inf, "dhRecbto"),
      xml: x,
    };
  });
}

export type ResultadoRecepcaoMdfe = { tipo: "protocolo"; protocolo: ProtocoloMdfe } | { tipo: "rejeitado"; cStat: string; xMotivo: string };

export function lerRetornoRecepcaoMdfe(resposta: string, chave: string): ResultadoRecepcaoMdfe {
  const ret = achar(lerXml(resposta), "retMDFe");
  if (!ret) throw new Error("Resposta do autorizador sem o retorno do MDF-e (retMDFe).");
  const p = lerProtocolos(resposta).find((x) => x.chave === chave) ?? lerProtocolos(resposta)[0];
  if (p) return { tipo: "protocolo", protocolo: p };
  // Sem protMDFe: recusado antes do processamento (esquema, certificado, assinatura etc.)
  return { tipo: "rejeitado", cStat: texto(ret, "cStat") ?? "", xMotivo: texto(ret, "xMotivo") ?? "" };
}

/** XML compactado (GZip) e em Base64, como pede a recepção síncrona. */
export function compactarMdfe(xml: string): string {
  return gzipSync(Buffer.from(xml, "utf8")).toString("base64");
}

export async function enviarMdfe(c: ConexaoSefazMdfe, mdfeXml: string, chave: string): Promise<ResultadoRecepcaoMdfe> {
  return lerRetornoRecepcaoMdfe(await chamar(c, "recepcao", compactarMdfe(mdfeXml), 90_000), chave);
}

export interface SituacaoMdfe {
  cStat: string;
  xMotivo: string;
  protocolo: ProtocoloMdfe | null;
  /** procEventoMDFe brutos (encerramento, cancelamento, inclusão de condutor) */
  eventos: string[];
}

/** Situação do MDF-e pela chave: 100 autorizado; 101 cancelado; 132 encerrado; 217 não consta. */
export async function consultarMdfe(c: ConexaoSefazMdfe, chave: string): Promise<SituacaoMdfe> {
  const corpo = `<consSitMDFe xmlns="${NS_MDFE}" versao="${VERSAO_MDFE}"><tpAmb>${tpAmb(c.ambiente)}</tpAmb><xServ>CONSULTAR</xServ><chMDFe>${chave}</chMDFe></consSitMDFe>`;
  const resposta = await chamar(c, "consulta", corpo);
  const ret = achar(lerXml(resposta), "retConsSitMDFe");
  if (!ret) throw new Error("Resposta do autorizador sem o retorno da consulta (retConsSitMDFe).");
  return {
    cStat: texto(ret, "cStat") ?? "",
    xMotivo: texto(ret, "xMotivo") ?? "",
    protocolo: lerProtocolos(resposta).find((p) => p.chave === chave) ?? null,
    eventos: trechosMdfe(resposta, "procEventoMDFe"),
  };
}

export async function statusServicoMdfe(c: ConexaoSefazMdfe): Promise<{ cStat: string; xMotivo: string; tempoMedio: string | null }> {
  const corpo = `<consStatServMDFe xmlns="${NS_MDFE}" versao="${VERSAO_MDFE}"><tpAmb>${tpAmb(c.ambiente)}</tpAmb><xServ>STATUS</xServ></consStatServMDFe>`;
  const ret = achar(lerXml(await chamar(c, "status", corpo, 30_000)), "retConsStatServMDFe");
  if (!ret) throw new Error("Resposta do autorizador sem o retorno do status (retConsStatServMDFe).");
  return { cStat: texto(ret, "cStat") ?? "", xMotivo: texto(ret, "xMotivo") ?? "", tempoMedio: texto(ret, "tMed") };
}

export interface NaoEncerrado {
  chave: string;
  protocolo: string;
}

/** MDF-e autorizados e ainda não encerrados do emitente (CNPJ ou CPF), na base do autorizador. */
export async function consultarNaoEncerrados(c: ConexaoSefazMdfe, documento: string): Promise<{ cStat: string; xMotivo: string; lista: NaoEncerrado[] }> {
  const doc = documento.toUpperCase().replace(/[^0-9A-Z]/g, "");
  const autor = doc.length === 11 ? `<CPF>${doc}</CPF>` : `<CNPJ>${doc.padStart(14, "0")}</CNPJ>`;
  const corpo = `<consMDFeNaoEnc xmlns="${NS_MDFE}" versao="${VERSAO_MDFE}"><tpAmb>${tpAmb(c.ambiente)}</tpAmb><xServ>CONSULTAR NÃO ENCERRADOS</xServ>${autor}</consMDFeNaoEnc>`;
  const resposta = lerXml(await chamar(c, "naoEncerrados", corpo));
  const ret = achar(resposta, "retConsMDFeNaoEnc");
  if (!ret) throw new Error("Resposta do autorizador sem o retorno da consulta (retConsMDFeNaoEnc).");
  const itens = (ret.infMDFe ?? []) as No[];
  return {
    cStat: texto(ret, "cStat") ?? "",
    xMotivo: texto(ret, "xMotivo") ?? "",
    lista: itens.map((i) => ({ chave: texto(i, "chMDFe") ?? "", protocolo: texto(i, "nProt") ?? "" })).filter((i) => /^\d{6}[0-9A-Z]{12}\d{26}$/.test(i.chave)),
  };
}

/** MDF-e com o protocolo de autorização (o arquivo que vale como documento fiscal). */
export function montarMdfeProc(mdfeXml: string, protMDFe: string): string {
  const mdfe = mdfeXml.replace(new RegExp(`^<MDFe xmlns="${NS_MDFE.replace(/[.]/g, "\\.")}"`), "<MDFe");
  return `<?xml version="1.0" encoding="UTF-8"?><mdfeProc xmlns="${NS_MDFE}" versao="${VERSAO_MDFE}">${mdfe}${protMDFe}</mdfeProc>`;
}

/** Chave e protocolo do MDF-e não encerrado citado na rejeição (611, 686, 462, 662): "[chMDFe: ...][nProt: ...]". */
export function mdfeCitadoNaRejeicao(xMotivo: string): NaoEncerrado | null {
  const chave = /chMDFe\s*:\s*([0-9A-Z]{44})/i.exec(xMotivo)?.[1];
  const protocolo = /nProt\s*:\s*(\d{15})/i.exec(xMotivo)?.[1];
  return chave ? { chave: chave.toUpperCase(), protocolo: protocolo ?? "" } : null;
}

// -----------------------------------------------------------------------------
// Eventos
// -----------------------------------------------------------------------------

export interface RetornoEventoMdfe {
  cStat: string;
  xMotivo: string;
  protocolo: string | null;
  registradoEm: string | null;
  /** retEventoMDFe bruto */
  xml: string | null;
}

/** 134 registrado com alerta; 135 registrado e vinculado; 136 registrado sem vínculo. */
export const EVENTO_MDFE_ACEITO = new Set(["134", "135", "136"]);

export function lerRetornoEventoMdfe(resposta: string): RetornoEventoMdfe {
  const bruto = trechosMdfe(resposta, "retEventoMDFe")[0] ?? null;
  const inf = bruto ? achar(lerXml(bruto), "infEvento") : null;
  if (!inf) throw new Error("Resposta do autorizador sem o retorno do evento (retEventoMDFe).");
  return {
    cStat: texto(inf, "cStat") ?? "",
    xMotivo: texto(inf, "xMotivo") ?? "",
    protocolo: texto(inf, "nProt"),
    registradoEm: texto(inf, "dhRegEvento"),
    xml: bruto,
  };
}

export async function enviarEventoMdfe(c: ConexaoSefazMdfe, eventoXml: string): Promise<RetornoEventoMdfe> {
  return lerRetornoEventoMdfe(await chamar(c, "evento", eventoXml));
}

function comNamespace(proc: string) {
  return /^<procEventoMDFe[^>]*xmlns=/.test(proc) ? proc : proc.replace(/^<procEventoMDFe/, `<procEventoMDFe xmlns="${NS_MDFE}"`);
}

/** O evento já registrado (tipo e sequência) entre os procEventoMDFe da consulta, com o retorno da SEFAZ. */
export function eventoMdfeRegistrado(eventos: string[], tipo: string, sequencia: number): { proc: string; retorno: RetornoEventoMdfe } | null {
  for (const proc of eventos) {
    const ret = trechosMdfe(proc, "retEventoMDFe")[0];
    const inf = ret ? achar(lerXml(ret), "infEvento") : null;
    if (texto(inf, "tpEvento") !== tipo || Number(texto(inf, "nSeqEvento")) !== sequencia) continue;
    const r = lerRetornoEventoMdfe(ret);
    if (EVENTO_MDFE_ACEITO.has(r.cStat)) return { proc: proc.startsWith("<?xml") ? proc : `<?xml version="1.0" encoding="UTF-8"?>${comNamespace(proc)}`, retorno: r };
  }
  return null;
}

export function montarProcEventoMdfe(eventoXml: string, retEvento: string): string {
  const ev = eventoXml.replace(new RegExp(`^<eventoMDFe xmlns="${NS_MDFE.replace(/[.]/g, "\\.")}"`), "<eventoMDFe");
  return `<?xml version="1.0" encoding="UTF-8"?><procEventoMDFe xmlns="${NS_MDFE}" versao="${VERSAO_MDFE}">${ev}${retEvento}</procEventoMDFe>`;
}
