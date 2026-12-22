import "server-only";
import type { Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";
import { XMLParser } from "fast-xml-parser";
import { carregarPdfMake } from "@/lib/relatorios/pdf";
import { barrasDoCodigo } from "@/lib/nfe-emissao/codigo-barras";
import { campo, cep, chaveFormatada, data, documento, grade, hora, num, tituloBloco, vazio } from "@/lib/nfe-emissao/danfe";
import { CATEGORIAS_VALE_PEDAGIO, TIPOS_CARGA, TIPOS_VALE_PEDAGIO, rotulo } from "./tipos";

/**
 * DAMDFE (Documento Auxiliar do MDF-e), retrato, modal rodoviário, conforme o
 * Anexo II do MOC 3.00b: identificação do emitente, do manifesto (modelo,
 * série, número, emissão, UF de carregamento e de descarga), QR Code,
 * código de barras CODE-128C da chave, protocolo, totais (quantidade de CT-e,
 * peso e valor da carga), veículos com o RNTRC, motoristas, percurso,
 * municípios de carregamento e descarga, seguro, produto predominante,
 * contratantes, documentos (chaves dos CT-e) e observações. Só imprime o que
 * está no XML. Homologação leva "SEM VALOR FISCAL"; sem protocolo, "PRÉVIA";
 * cancelado ou encerrado, a marca d'água correspondente.
 */

type Obj = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (nome) =>
    ["infMunCarrega", "infPercurso", "infMunDescarga", "infCTe", "infNFe", "condutor", "veicReboque", "infContratante", "seg", "nAver", "infPag", "Comp", "autXML", "infCIOT", "disp"].includes(nome),
});

function no(o: unknown, ...caminho: string[]): Obj | null {
  let atual: unknown = o;
  for (const c of caminho) {
    if (!atual || typeof atual !== "object") return null;
    atual = (atual as Obj)[c];
  }
  return atual && typeof atual === "object" && !Array.isArray(atual) ? (atual as Obj) : null;
}
function lista(o: unknown, ...caminho: string[]): Obj[] {
  let atual: unknown = o;
  for (const c of caminho) {
    if (!atual || typeof atual !== "object") return [];
    atual = (atual as Obj)[c];
  }
  return Array.isArray(atual) ? (atual as Obj[]) : atual && typeof atual === "object" ? [atual as Obj] : [];
}
function val(o: unknown, ...caminho: string[]): string | null {
  let atual: unknown = o;
  for (const c of caminho) {
    if (!atual || typeof atual !== "object") return null;
    atual = (atual as Obj)[c];
  }
  if (atual == null) return null;
  if (typeof atual === "object") return ((atual as Obj)["#text"] as string) ?? null;
  return String(atual);
}

const numeroMdfe = (n: string | null) => (n ? n.padStart(9, "0").replace(/^(\d{3})(\d{3})(\d{3})$/, "$1.$2.$3") : "");
const placa = (p: string | null) => (p && /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : (p ?? ""));
const texto = (t: string, extra: Obj = {}): TableCell => ({ text: t, fontSize: 7, ...extra }) as TableCell;
const cabecalho = (t: string): TableCell => ({ text: t, fontSize: 5.5, bold: true }) as TableCell;

export interface OpcoesDamdfe {
  situacao?: "cancelado" | "encerrado" | null;
  logo?: string | null;
}

export async function gerarDamdfe(xml: string, opcoes: OpcoesDamdfe = {}): Promise<Buffer> {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("XML inválido.");
  const raiz = parser.parse(xml) as Obj;
  const mdfe = no(raiz, "mdfeProc", "MDFe") ?? no(raiz, "MDFe");
  const inf = no(mdfe, "infMDFe");
  if (!inf) throw new Error("XML de MDF-e inválido.");
  const prot = no(raiz, "mdfeProc", "protMDFe", "infProt");
  const chave = String(inf["@_Id"] ?? "").replace(/^MDFe/, "");
  const qr = val(mdfe, "infMDFeSupl", "qrCodMDFe");
  const ide = no(inf, "ide");
  const emit = no(inf, "emit");
  const ee = no(emit, "enderEmit");
  const rodo = no(inf, "infModal", "rodo");
  const antt = no(rodo, "infANTT");
  const tracao = no(rodo, "veicTracao");
  const reboques = lista(rodo, "veicReboque");
  const condutores = lista(tracao, "condutor");
  const descargas = lista(inf, "infDoc", "infMunDescarga");
  const tot = no(inf, "tot");
  const pred = no(inf, "prodPred");
  const homologacao = val(ide, "tpAmb") === "2";
  const nMdf = numeroMdfe(val(ide, "nMDF"));
  const serie = val(ide, "serie") ?? "";

  // Identificação: emitente, DAMDFE, QR Code
  const emitente: TableCell = {
    stack: [
      ...(opcoes.logo ? [{ image: opcoes.logo, fit: [80, 34], margin: [0, 0, 0, 2] } as Content] : []),
      { text: val(emit, "xNome") ?? "", bold: true, fontSize: 9 },
      {
        text: [
          `CNPJ/CPF: ${documento(val(emit, "CNPJ") ?? val(emit, "CPF"))}   IE: ${val(emit, "IE") ?? ""}   RNTRC: ${val(antt, "RNTRC") ?? ""}`,
          [val(ee, "xLgr"), val(ee, "nro"), val(ee, "xCpl"), val(ee, "xBairro")].filter(Boolean).join(", "),
          `${val(ee, "xMun") ?? ""} - ${val(ee, "UF") ?? ""}   CEP ${cep(val(ee, "CEP"))}${val(ee, "fone") ? `   Fone: ${val(ee, "fone")}` : ""}`,
        ].join("\n"),
        fontSize: 7,
      },
    ],
  } as TableCell;
  const titulo: TableCell = {
    stack: [
      { text: "DAMDFE", bold: true, fontSize: 13, alignment: "center" },
      { text: "Documento Auxiliar de Manifesto Eletrônico de Documentos Fiscais", fontSize: 6.5, alignment: "center" },
      { text: "MODAL RODOVIÁRIO DE CARGA", bold: true, fontSize: 7.5, alignment: "center", margin: [0, 4, 0, 0] },
    ],
  } as TableCell;
  const qrCode: TableCell = qr ? ({ stack: [{ qr, fit: 78, alignment: "center" }] } as TableCell) : vazio();
  const identificacao = grade(["*", 150, 86], [[emitente, titulo, qrCode]]);

  const dados = grade([34, 28, 54, 22, "*", 40, 40], [
    [
      campo("MODELO", "58", { alinhar: "center" }),
      campo("SÉRIE", serie, { alinhar: "center" }),
      campo("NÚMERO", nMdf, { alinhar: "center" }),
      campo("FL", "1/1", { alinhar: "center" }),
      campo("DATA E HORA DE EMISSÃO", `${data(val(ide, "dhEmi"))} ${hora(val(ide, "dhEmi"))}`, { alinhar: "center" }),
      campo("UF CARREG.", val(ide, "UFIni"), { alinhar: "center" }),
      campo("UF DESCAR.", val(ide, "UFFim"), { alinhar: "center" }),
    ],
  ]);

  const barras = barrasDoCodigo(chave, 330, 30);
  const protocolo = prot
    ? `${val(prot, "nProt") ?? ""} - ${data(val(prot, "dhRecbto"))} ${hora(val(prot, "dhRecbto"))}`
    : "PRÉVIA: AINDA SEM AUTORIZAÇÃO DA SEFAZ";
  const blocoChave = grade(["*", 200], [
    [
      {
        stack: [
          { canvas: barras.map((b) => ({ type: "rect", x: b.x, y: 0, w: b.w, h: b.h, color: "#000000" })), margin: [0, 2, 0, 3] },
          { text: "CHAVE DE ACESSO", fontSize: 5 },
          { text: chaveFormatada(chave), bold: true, fontSize: 7.5 },
        ],
      } as TableCell,
      {
        stack: [
          { text: "Consulte em https://dfe-portal.svrs.rs.gov.br/MDFE/Consulta", fontSize: 6, margin: [0, 2, 0, 6] },
          { text: "PROTOCOLO DE AUTORIZAÇÃO DE USO", fontSize: 5, bold: true },
          { text: protocolo, fontSize: 7.5, bold: !!prot },
        ],
      } as TableCell,
    ],
  ]);

  const qtdCte = val(tot, "qCTe") ?? "0";
  const qtdNfe = val(tot, "qNFe") ?? "0";
  const totais = grade(["*", "*", "*", "*"], [
    [
      campo("QTD. CT-e", qtdCte, { alinhar: "center" }),
      campo("QTD. NF-e", qtdNfe, { alinhar: "center" }),
      campo(`PESO TOTAL (${val(tot, "cUnid") === "02" ? "TON" : "KG"})`, num(val(tot, "qCarga"), 4), { alinhar: "center" }),
      campo("VALOR TOTAL DA CARGA (R$)", num(val(tot, "vCarga")), { alinhar: "center" }),
    ],
  ]);

  // Veículos e motoristas
  const veiculos = [tracao, ...reboques].filter(Boolean) as Obj[];
  const linhasVeiculo = veiculos.map((v, i) => [
    texto(i === 0 ? "Tração" : `Reboque ${i}`),
    texto(placa(val(v, "placa")), { bold: true }),
    texto(val(v, "RENAVAM") ?? ""),
    texto(val(v, "UF") ?? ""),
    texto(num(val(v, "tara"), 0), { alignment: "right" }),
    texto(val(v, "capKG") ? num(val(v, "capKG"), 0) : "", { alignment: "right" }),
    texto(val(v, "prop", "RNTRC") ?? val(antt, "RNTRC") ?? ""),
  ]);
  const blocoVeiculos = grade([46, 56, 70, 24, 48, 56, "*"], [
    [cabecalho("VEÍCULO"), cabecalho("PLACA"), cabecalho("RENAVAM"), cabecalho("UF"), cabecalho("TARA (KG)"), cabecalho("CAPAC. (KG)"), cabecalho("RNTRC")],
    ...(linhasVeiculo.length ? linhasVeiculo : [[vazio(), vazio(), vazio(), vazio(), vazio(), vazio(), vazio()]]),
  ]);
  const blocoCondutores = grade([90, "*"], [
    [cabecalho("CPF"), cabecalho("NOME DO MOTORISTA")],
    ...(condutores.length ? condutores.map((c) => [texto(documento(val(c, "CPF"))), texto(val(c, "xNome") ?? "")]) : [[vazio(), vazio()]]),
  ]);

  // Percurso, carregamento e descarga
  const percurso = [val(ide, "UFIni"), ...lista(ide, "infPercurso").map((p) => val(p, "UFPer")), val(ide, "UFFim")].filter(Boolean).join(" > ");
  const carregamento = lista(ide, "infMunCarrega")
    .map((m) => val(m, "xMunCarrega"))
    .filter(Boolean)
    .join(", ");
  const descarga = descargas
    .map((d) => val(d, "xMunDescarga"))
    .filter(Boolean)
    .join(", ");
  const inicio = val(ide, "dhIniViagem");
  const viagem = grade(["*", "*", "*"], [
    [
      campo("PERCURSO (UF)", percurso),
      campo("CARREGAMENTO", `${carregamento}${inicio ? ` — início ${data(inicio)} ${hora(inicio).slice(0, 5)}` : ""}`),
      campo("DESCARGA", descarga),
    ],
  ]);

  // Seguro, produto, contratantes e pagamento
  const seguro = lista(inf, "seg")
    .map((s) => {
      const aver = (((s as Obj).nAver as unknown[] | undefined) ?? []).map(String);
      return [
        `Responsável: ${val(s, "infResp", "respSeg") === "2" ? "contratante" : "emitente"}`,
        val(s, "infSeg", "xSeg") ? `Seguradora: ${val(s, "infSeg", "xSeg")} (CNPJ ${documento(val(s, "infSeg", "CNPJ"))})` : null,
        val(s, "nApol") ? `Apólice: ${val(s, "nApol")}` : null,
        aver.length ? `Averbação: ${aver.join(", ")}` : null,
      ]
        .filter(Boolean)
        .join("   ");
    })
    .join("\n");
  const lot = no(pred, "infLotacao");
  const produto = pred
    ? `${val(pred, "xProd") ?? ""} — ${rotulo(TIPOS_CARGA, val(pred, "tpCarga"))}${val(pred, "NCM") ? ` — NCM ${val(pred, "NCM")}` : ""}` +
      (lot ? ` — Lotação: carrega no CEP ${cep(val(lot, "infLocalCarrega", "CEP"))}, descarrega no CEP ${cep(val(lot, "infLocalDescarrega", "CEP"))}` : "")
    : "";
  const contratantes = lista(antt, "infContratante")
    .map((c) => `${val(c, "xNome") ?? ""} (${documento(val(c, "CNPJ") ?? val(c, "CPF") ?? val(c, "idEstrangeiro"))})`)
    .join("; ");
  const pagamentos = lista(antt, "infPag")
    .map((p) => {
      const banco = no(p, "infBanc");
      const onde = val(banco, "PIX") ? `PIX ${val(banco, "PIX")}` : val(banco, "codBanco") ? `banco ${val(banco, "codBanco")} agência ${val(banco, "codAgencia")}` : val(banco, "CNPJIPEF") ? `IPEF ${documento(val(banco, "CNPJIPEF"))}` : "";
      const prazo = no(p, "infPrazo");
      return `R$ ${num(val(p, "vContrato"))} ${val(p, "indPag") === "1" ? `a prazo (vence ${data(val(prazo, "dVenc"))})` : "à vista"}${onde ? `, ${onde}` : ""}`;
    })
    .join("; ");
  const ciots = lista(antt, "infCIOT")
    .map((c) => `${val(c, "CIOT") ?? ""} (gerado por ${documento(val(c, "CNPJ") ?? val(c, "CPF"))})`)
    .join("; ");
  const valePed = no(antt, "valePed");
  const vales = valePed
    ? `${rotulo(CATEGORIAS_VALE_PEDAGIO, val(valePed, "categCombVeic"))} — ` +
      lista(valePed, "disp")
        .map(
          (d) =>
            `R$ ${num(val(d, "vValePed"))}${val(d, "tpValePed") ? ` ${rotulo(TIPOS_VALE_PEDAGIO, val(d, "tpValePed"))}` : ""}, fornecedora ${documento(val(d, "CNPJForn"))}` +
            `${val(d, "nCompra") ? `, IDVPO ${val(d, "nCompra")}` : ""}${val(d, "CNPJPg") || val(d, "CPFPg") ? `, pago por ${documento(val(d, "CNPJPg") ?? val(d, "CPFPg"))}` : ""}`,
        )
        .join("; ")
    : "";
  const informacoes = grade(["*"], [
    [campo("SEGURO DA CARGA", seguro)],
    [campo("PRODUTO PREDOMINANTE", produto)],
    [campo("CONTRATANTE(S) DO TRANSPORTE", contratantes)],
    ...(ciots ? [[campo("CIOT", ciots)]] : []),
    ...(vales ? [[campo("VALE-PEDÁGIO", vales)]] : []),
    ...(pagamentos ? [[campo("PAGAMENTO DO FRETE", pagamentos)]] : []),
  ]);

  // Documentos (chaves dos CT-e por município de descarga)
  const docs = descargas.flatMap((d) =>
    [...lista(d, "infCTe").map((c) => ["CT-e", val(c, "chCTe") ?? ""]), ...lista(d, "infNFe").map((n) => ["NF-e", val(n, "chNFe") ?? ""])].map(([tipo, k]) => [
      texto(tipo, { fontSize: 6.5 }),
      texto(chaveFormatada(k), { fontSize: 6.5 }),
      texto(val(d, "xMunDescarga") ?? "", { fontSize: 6.5 }),
    ]),
  );
  const documentos = grade([30, "*", 110], [[cabecalho("TIPO"), cabecalho("CHAVE DE ACESSO"), cabecalho("DESCARGA EM")], ...(docs.length ? docs : [[vazio(), vazio(), vazio()]])]);

  const observacoes = [
    val(inf, "infAdic", "infCpl"),
    val(inf, "infAdic", "infAdFisco"),
    homologacao ? "MDF-e EMITIDO EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL." : null,
    !prot ? "PRÉVIA PARA CONFERÊNCIA: este MDF-e ainda não foi autorizado pela SEFAZ e não acompanha a carga." : null,
  ]
    .filter(Boolean)
    .join("\n");
  const blocoObs = grade(["*"], [[{ text: observacoes || " ", fontSize: 6.5, margin: [0, 0, 0, 6] } as TableCell]]);

  const marca = opcoes.situacao === "cancelado" ? "CANCELADO" : opcoes.situacao === "encerrado" ? "ENCERRADO" : !prot ? "PRÉVIA" : homologacao ? "SEM VALOR FISCAL" : null;
  const doc: TDocumentDefinitions = {
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: [14, 14, 14, 22],
    defaultStyle: { font: "Helvetica", fontSize: 7, lineHeight: 1.05 },
    info: { title: `DAMDFE ${nMdf} - ${chave}`, author: val(emit, "xNome") ?? "" },
    background: (_p, tamanho) =>
      (marca
        ? {
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${tamanho.width}" height="${tamanho.height}"><text x="${tamanho.width / 2}" y="${tamanho.height / 2}" font-family="Helvetica" font-size="${marca.length > 10 ? 58 : 80}" fill="#B0B0B0" text-anchor="middle" transform="rotate(-40 ${tamanho.width / 2} ${tamanho.height / 2})">${marca}</text></svg>`,
            absolutePosition: { x: 0, y: 0 },
          }
        : null) as Content,
    footer: (pagina, total) => ({ text: `Folha ${pagina}/${total}`, alignment: "right", fontSize: 6, margin: [14, 4, 14, 0] }),
    content: [
      ...(homologacao ? [{ text: "MDF-e EMITIDO EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL", bold: true, color: "#CC0000", alignment: "center", margin: [0, 0, 0, 3] } as Content] : []),
      identificacao,
      dados,
      blocoChave,
      totais,
      tituloBloco("VEÍCULOS"),
      blocoVeiculos,
      tituloBloco("MOTORISTAS"),
      blocoCondutores,
      tituloBloco("VIAGEM"),
      viagem,
      tituloBloco("INFORMAÇÕES DA CARGA E DO TRANSPORTE"),
      informacoes,
      tituloBloco("DOCUMENTOS FISCAIS VINCULADOS"),
      documentos,
      tituloBloco("OBSERVAÇÕES"),
      blocoObs,
    ],
  };
  const pm = await carregarPdfMake();
  return pm.createPdf(doc).getBuffer();
}
