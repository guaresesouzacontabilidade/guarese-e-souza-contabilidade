import { describe, expect, it, beforeAll, afterAll } from "vitest";
import forge from "node-forge";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { DOMParser } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";
import { chaveValida } from "@/lib/fiscal/chave";
import { chaveCte } from "@/lib/cte-emissao/cte";
import { chaveMdfe, inicioViagemUtc, mdfeAssinado, montarMdfe } from "@/lib/mdfe-emissao/mdfe";
import { eventoCancelamentoMdfe, eventoEncerramentoMdfe, eventoInclusaoCondutorMdfe } from "@/lib/mdfe-emissao/eventos";
import {
  consultarMdfe,
  consultarNaoEncerrados,
  enviarEventoMdfe,
  enviarMdfe,
  eventoMdfeRegistrado,
  mdfeCitadoNaRejeicao,
  montarMdfeProc,
  montarProcEventoMdfe,
  statusServicoMdfe,
  urlServicoMdfe,
  type ConexaoSefazMdfe,
} from "@/lib/mdfe-emissao/sefaz";
import { percursoValido, sugerirPercurso, type EntradaMdfe } from "@/lib/mdfe-emissao/tipos";

/**
 * MDF-e modelo 58 (leiaute 3.00b, esquemas PL_MDFe_300b da NT 2025.001 em
 * tests/fixtures/mdfe-xsd-300b, publicados no Portal do MDF-e da SVRS): o XML
 * gerado passa nos esquemas oficiais, a assinatura confere e a conversa com o
 * autorizador (SOAP 1.2) é testada contra um servidor local que faz o papel da
 * SEFAZ. Nada sai da máquina. Dados fictícios.
 */
function par() {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const k = forge.pki.privateKeyFromPem(pem) as forge.pki.rsa.PrivateKey;
  return { pem, k, pub: forge.pki.setRsaPublicKey(k.n, k.e) };
}
function cert(p: ReturnType<typeof par>, cn: string, emissor?: { p: ReturnType<typeof par>; c: forge.pki.Certificate }, dns?: string) {
  const c = forge.pki.createCertificate();
  c.publicKey = p.pub;
  c.serialNumber = "01" + randomBytes(6).toString("hex");
  c.validity.notBefore = new Date(Date.now() - 86_400_000);
  c.validity.notAfter = new Date(Date.now() + 86_400_000);
  const sujeito = [{ name: "commonName", value: cn }];
  c.setSubject(sujeito);
  c.setIssuer(emissor ? emissor.c.subject.attributes : sujeito);
  c.setExtensions([{ name: "basicConstraints", cA: !emissor }, ...(dns ? [{ name: "subjectAltName", altNames: [{ type: 2, value: dns }] }] : [])]);
  c.sign(emissor?.p.k ?? p.k, forge.md.sha256.create());
  return { c, pem: forge.pki.certificateToPem(c) };
}

const pAc = par();
const ac = cert(pAc, "AC TESTE LOCAL");
const pEmp = par();
const cEmp = cert(pEmp, "TRANSPORTADORA FICTICIA LTDA:11444777000161", { p: pAc, c: ac.c });
const chaves = { chavePem: pEmp.pem, certificadoPem: cEmp.pem };

const temXmllint = (() => {
  try {
    execFileSync("xmllint", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

function validar(xml: string, esquema: string) {
  const pasta = mkdtempSync(join(tmpdir(), "mdfe-xsd-"));
  cpSync(resolve("tests/fixtures/mdfe-xsd-300b"), pasta, { recursive: true });
  const arq = join(pasta, "doc.xml");
  writeFileSync(arq, xml.replace(/^<\?xml[^>]*\?>/, ""));
  try {
    execFileSync("xmllint", ["--noout", "--schema", join(pasta, esquema), arq], { stdio: "pipe" });
    return "ok";
  } catch (e) {
    return String((e as { stderr?: Buffer }).stderr ?? e);
  }
}

/** O conteúdo dos grupos "any" (modal e detalhe do evento) é validado no esquema próprio. */
const trecho = (xml: string, nome: string) => new RegExp(`<${nome}\\b[\\s\\S]*?</${nome}>`).exec(xml)![0].replace(`<${nome}`, `<${nome} xmlns="http://www.portalfiscal.inf.br/mdfe"`);

function assinaturaConfere(xml: string) {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const v = new SignedXml({ publicCert: chaves.certificadoPem });
  v.loadSignature(doc.getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "Signature")[0] as unknown as Node);
  return v.checkSignature(xml);
}

const quando = new Date("2026-12-17T13:00:00Z");
const cte = (n: number) => chaveCte({ uf: "GO", emitidoEm: quando, documento: "11444777000161", serie: 1, numero: n, codigoNumerico: String(40000000 + n) });

/** Viagem de soja de Bom Jardim de Goiás (GO) a Uberlândia (MG): carga lotação, um CT-e. */
const lotacao: EntradaMdfe = {
  ambiente: "homologacao",
  emitidoEm: quando,
  serie: 1,
  numero: 15,
  codigoNumerico: "73519284",
  emitente: {
    tipo: "cnpj",
    documento: "11444777000161",
    nome: "TRANSPORTADORA FICTICIA LTDA",
    fantasia: "FICTICIA TRANSPORTES",
    inscricaoEstadual: "101234567",
    endereco: { logradouro: "Rodovia GO-060", numero: "KM 3", complemento: null, bairro: "Setor Industrial", codigoMunicipio: "5203401", municipio: "Bom Jardim de Goiás", uf: "GO", cep: "76245000", telefone: "6436520000" },
  },
  rntrc: "01234567",
  ufInicio: "GO",
  ufFim: "MG",
  carregamento: [{ codigoMunicipio: "5203401", municipio: "Bom Jardim de Goiás" }],
  percurso: [],
  inicioViagem: "2026-12-17T14:30",
  descarga: [{ codigoMunicipio: "3170206", municipio: "Uberlândia", ctes: [cte(101)] }],
  contratantes: [{ tipo: "cnpj", documento: "12345678000195", nome: "Fazenda Exemplo & Filhos" }],
  pagamento: { responsavel: { tipo: "cnpj", documento: "12345678000195", nome: "Fazenda Exemplo & Filhos" }, valor: "6200", forma: "vista", vencimento: null, banco: { tipo: "pix", pix: "financeiro@ficticia.com.br" } },
  veiculo: { placa: "QBA1C23", renavam: "12345678901", taraKg: 9500, capacidadeKg: null, capacidadeM3: null, tipoRodado: "03", tipoCarroceria: "00", uf: "GO" },
  reboques: [{ placa: "QBB2D34", renavam: null, taraKg: 7800, capacidadeKg: 37000, capacidadeM3: 90, tipoCarroceria: "03", uf: "GO" }],
  condutores: [{ nome: "JOÃO DA SILVA", cpf: "52998224725" }],
  seguro: { seguradora: { nome: "SEGURADORA EXEMPLO", cnpj: "11222333000181" }, apolice: "AP-2026-001", averbacoes: ["0001234567890"] },
  produto: { tipoCarga: "01", descricao: "SOJA EM GRÃOS", ncm: "12019000", lotacao: { cepCarregamento: "76245000", cepDescarga: "38400000" } },
  totais: { qtdCte: 1, valorCarga: "92500", pesoKg: "37000" },
  observacoes: "Motorista leva a nota original.",
  responsavelTecnico: { cnpj: "11444777000161", contato: "Escritório Contábil Exemplo", email: "contato@exemplo.com.br", telefone: "6430000000" },
  autorizadosXml: ["11444777000161"],
};

/** Viagem fracionada de GO para SP (dois CT-e, dois municípios de descarga), pagamento a prazo por banco. */
const fracionada: EntradaMdfe = {
  ...lotacao,
  numero: 16,
  ufFim: "SP",
  percurso: ["MG"],
  inicioViagem: null,
  descarga: [
    { codigoMunicipio: "3548500", municipio: "Santos", ctes: [cte(102)] },
    { codigoMunicipio: "3550308", municipio: "São Paulo", ctes: [cte(103)] },
  ],
  contratantes: [
    { tipo: "cnpj", documento: "12345678000195", nome: "Fazenda Exemplo" },
    { tipo: "cpf", documento: "39053344705", nome: "Produtor Exemplo" },
  ],
  pagamento: null,
  produto: { tipoCarga: "05", descricao: "CARGA GERAL", ncm: null, lotacao: null },
  totais: { qtdCte: 2, valorCarga: "150000.5", pesoKg: "24500.125" },
  observacoes: null,
};

describe("MDF-e: chave, percurso e endereços", () => {
  it("chave de acesso do modelo 58 com dígito verificador; endereços da SVRS", () => {
    const k = chaveMdfe({ uf: "GO", emitidoEm: quando, documento: "11444777000161", serie: 1, numero: 15, codigoNumerico: "73519284" });
    expect(k).toMatch(/^5226121144477700016158001000000015173519284\d$/);
    expect(chaveValida(k)).toBe(true);
    expect(urlServicoMdfe("producao", "recepcao")).toBe("https://mdfe.svrs.rs.gov.br/ws/MDFeRecepcaoSinc/MDFeRecepcaoSinc.asmx");
    expect(urlServicoMdfe("homologacao", "naoEncerrados")).toBe("https://mdfe-homologacao.svrs.rs.gov.br/ws/MDFeConsNaoEnc/MDFeConsNaoEnc.asmx");
    expect(inicioViagemUtc("2026-12-17T14:30", "MT")).toBe("2026-12-17T14:30:00-04:00");
  });

  it("percurso pelas divisas: sugestão com menos estados e conferência da ordem", () => {
    expect(sugerirPercurso("GO", "MG")).toEqual([]);
    expect(sugerirPercurso("GO", "SP")).toEqual(["MG"]);
    expect(sugerirPercurso("GO", "RS")).toEqual(["MS", "PR", "SC"]);
    expect(sugerirPercurso("MT", "BA")).toEqual(["TO"]);
    expect(sugerirPercurso("TO", "MG")).toEqual(["GO"]);
    expect(sugerirPercurso("GO", "PE")).toEqual(["BA"]);
    expect(sugerirPercurso("GO", "GO")).toEqual([]);
    expect(percursoValido("GO", "SP", ["MG"])).toBe(true);
    expect(percursoValido("GO", "SP", ["MS"])).toBe(true);
    expect(percursoValido("GO", "SP", [])).toBe(false);
    expect(percursoValido("GO", "SP", ["MT"])).toBe(false);
    expect(percursoValido("GO", "GO", ["MG"])).toBe(false);
  });
});

describe("MDF-e: XML no esquema oficial", () => {
  it.skipIf(!temXmllint)("carga lotação: seguro, contratante, pagamento à vista no PIX, NCM, CEPs, carreta e assinatura", () => {
    const m = mdfeAssinado(lotacao, chaves);
    expect(validar(m.xml, "mdfe_v3.00.xsd")).toBe("ok");
    expect(validar(trecho(m.xml, "rodo"), "mdfeModalRodoviario_v3.00.xsd")).toBe("ok");
    expect(assinaturaConfere(m.xml)).toBe(true);
    expect(m.xml).toContain("<tpEmit>1</tpEmit><mod>58</mod>");
    expect(m.xml).not.toContain("<tpTransp>");
    expect(m.xml).toContain("<dhIniViagem>2026-12-17T14:30:00-03:00</dhIniViagem>");
    expect(m.xml).toContain("<infContratante><xNome>Fazenda Exemplo &amp; Filhos</xNome><CNPJ>12345678000195</CNPJ></infContratante>");
    expect(m.xml).toContain("<Comp><tpComp>04</tpComp><vComp>6200.00</vComp></Comp><vContrato>6200.00</vContrato><indPag>0</indPag><infBanc><PIX>financeiro@ficticia.com.br</PIX></infBanc>");
    expect(m.xml).toContain("<seg><infResp><respSeg>1</respSeg><CNPJ>11444777000161</CNPJ></infResp><infSeg><xSeg>SEGURADORA EXEMPLO</xSeg><CNPJ>11222333000181</CNPJ></infSeg><nApol>AP-2026-001</nApol><nAver>0001234567890</nAver></seg>");
    expect(m.xml).toContain("<prodPred><tpCarga>01</tpCarga><xProd>SOJA EM GRÃOS</xProd><NCM>12019000</NCM><infLotacao><infLocalCarrega><CEP>76245000</CEP></infLocalCarrega><infLocalDescarrega><CEP>38400000</CEP></infLocalDescarrega></infLotacao></prodPred>");
    expect(m.xml).toContain("<tot><qCTe>1</qCTe><vCarga>92500.00</vCarga><cUnid>01</cUnid><qCarga>37000.0000</qCarga></tot>");
    expect(m.xml).toContain("<veicTracao><placa>QBA1C23</placa><RENAVAM>12345678901</RENAVAM><tara>9500</tara><condutor><xNome>JOÃO DA SILVA</xNome><CPF>52998224725</CPF></condutor><tpRod>03</tpRod><tpCar>00</tpCar><UF>GO</UF></veicTracao>");
    expect(m.xml).toContain(`<qrCodMDFe>https://dfe-portal.svrs.rs.gov.br/mdfe/qrCode?chMDFe=${m.chave}&amp;tpAmb=2</qrCodMDFe>`);
  });

  it.skipIf(!temXmllint)("caminhão e carreta de terceiros: o dono vai no grupo prop, válido no esquema", () => {
    const autonomo = { tipo: "cpf", documento: "52998224725", nome: "JOSÉ AUTÔNOMO", rntrc: "55165255", ie: null, uf: "GO", tipoProp: "1" };
    const empresa = { tipo: "cnpj", documento: "11222333000181", nome: "OUTRA TRANSPORTADORA LTDA", rntrc: "12345678", ie: "109442695", uf: "MT", tipoProp: "2" };
    const m = mdfeAssinado({ ...lotacao, veiculo: { ...lotacao.veiculo, prop: autonomo }, reboques: lotacao.reboques.map((r) => ({ ...r, prop: empresa })) }, chaves);
    expect(validar(m.xml, "mdfe_v3.00.xsd")).toBe("ok");
    expect(validar(trecho(m.xml, "rodo"), "mdfeModalRodoviario_v3.00.xsd")).toBe("ok");
    expect(m.xml).toContain("<tara>9500</tara><prop><CPF>52998224725</CPF><RNTRC>55165255</RNTRC><xNome>JOSÉ AUTÔNOMO</xNome><IE></IE><UF>GO</UF><tpProp>1</tpProp></prop><condutor>");
    expect(m.xml).toContain("<prop><CNPJ>11222333000181</CNPJ><RNTRC>12345678</RNTRC><xNome>OUTRA TRANSPORTADORA LTDA</xNome><IE>109442695</IE><UF>MT</UF><tpProp>2</tpProp></prop><tpCar>03</tpCar>");
    expect(() => montarMdfe({ ...lotacao, veiculo: { ...lotacao.veiculo, prop: { ...autonomo, rntrc: "123" } } })).toThrow(/RNTRC/);
  });

  it.skipIf(!temXmllint)("fracionada: percurso, dois municípios de descarga, contratante pessoa física, sem lotação e pagamento", () => {
    const m = mdfeAssinado(fracionada, chaves);
    expect(validar(m.xml, "mdfe_v3.00.xsd")).toBe("ok");
    expect(validar(trecho(m.xml, "rodo"), "mdfeModalRodoviario_v3.00.xsd")).toBe("ok");
    expect(m.xml).toContain("<UFIni>GO</UFIni><UFFim>SP</UFFim>");
    expect(m.xml).toContain("<infPercurso><UFPer>MG</UFPer></infPercurso>");
    expect(m.xml).toContain("<CPF>39053344705</CPF>");
    expect(m.xml).not.toContain("<infPag>");
    expect(m.xml).not.toContain("<infLotacao>");
    expect(m.xml).toContain("<tot><qCTe>2</qCTe><vCarga>150000.50</vCarga><cUnid>01</cUnid><qCarga>24500.1250</qCarga></tot>");
    // A prazo, com banco e agência
    const prazo = mdfeAssinado(
      { ...lotacao, pagamento: { ...lotacao.pagamento!, forma: "prazo", vencimento: "2027-01-15", banco: { tipo: "banco", banco: "001", agencia: "1234" } } },
      chaves,
    );
    expect(validar(trecho(prazo.xml, "rodo"), "mdfeModalRodoviario_v3.00.xsd")).toBe("ok");
    expect(prazo.xml).toContain("<indPag>1</indPag><infPrazo><nParcela>001</nParcela><dVenc>2027-01-15</dVenc><vParcela>6200.00</vParcela></infPrazo><infBanc><codBanco>001</codBanco><codAgencia>1234</codAgencia></infBanc>");
  });

  it.skipIf(!temXmllint)("CIOT (NT 2026.001) e vale-pedágio obrigatório no infANTT, na ordem do leiaute", async () => {
    const m = mdfeAssinado(
      {
        ...lotacao,
        ciot: [
          { codigo: "123456789012", tipo: "cnpj", documento: "11444777000161" },
          { codigo: "210987654321", tipo: "cpf", documento: "52998224725" },
        ],
        valePedagio: {
          categoria: "07",
          dispositivos: [
            { fornecedorCnpj: "11222333000181", pagador: { tipo: "cnpj", documento: "12345678000195" }, idvpo: "98765432100012345678", valor: "312.4", tipo: "01" },
            { fornecedorCnpj: "11222333000181", pagador: null, idvpo: null, valor: "45", tipo: null },
          ],
        },
      },
      chaves,
    );
    expect(validar(m.xml, "mdfe_v3.00.xsd")).toBe("ok");
    expect(validar(trecho(m.xml, "rodo"), "mdfeModalRodoviario_v3.00.xsd")).toBe("ok");
    expect(m.xml).toContain(
      "<infANTT><RNTRC>01234567</RNTRC>" +
        "<infCIOT><CIOT>123456789012</CIOT><CNPJ>11444777000161</CNPJ></infCIOT>" +
        "<infCIOT><CIOT>210987654321</CIOT><CPF>52998224725</CPF></infCIOT>" +
        "<valePed>" +
        "<disp><CNPJForn>11222333000181</CNPJForn><CNPJPg>12345678000195</CNPJPg><nCompra>98765432100012345678</nCompra><vValePed>312.40</vValePed><tpValePed>01</tpValePed></disp>" +
        "<disp><CNPJForn>11222333000181</CNPJForn><vValePed>45.00</vValePed></disp>" +
        "<categCombVeic>07</categCombVeic></valePed>" +
        "<infContratante>",
    );
    // O DAMDFE mostra o CIOT e o vale-pedágio
    const { gerarDamdfe } = await import("@/lib/mdfe-emissao/damdfe");
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await gerarDamdfe(m.xml);
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: true });
    expect(text).toContain("123456789012");
    expect(text).toContain("VALE-PEDÁGIO");
    expect(text).toContain("98765432100012345678");
    expect(() => montarMdfe({ ...lotacao, ciot: [{ codigo: "12345", tipo: "cnpj", documento: "11444777000161" }] })).toThrow(/CIOT/);
    expect(() => montarMdfe({ ...lotacao, valePedagio: { categoria: "", dispositivos: [{ fornecedorCnpj: "11222333000181", pagador: null, idvpo: null, valor: "10", tipo: "01" }] } })).toThrow(/categoria/);
  });

  it("recusa o que a SEFAZ recusaria: percurso fora das divisas, lotação incompleta, sem averbação", () => {
    expect(() => montarMdfe({ ...fracionada, percurso: [] })).toThrow(/Percurso/);
    expect(() => montarMdfe({ ...lotacao, produto: { ...lotacao.produto, ncm: null } })).toThrow(/lotação/);
    expect(() => montarMdfe({ ...lotacao, pagamento: null })).toThrow(/lotação/);
    expect(() => montarMdfe({ ...lotacao, seguro: { ...lotacao.seguro, averbacoes: [] } })).toThrow(/averbação/);
    expect(() => montarMdfe({ ...lotacao, descarga: [{ ...lotacao.descarga[0], ctes: ["123"] }] })).toThrow(/CT-e/);
  });

  it.skipIf(!temXmllint)("eventos: encerramento, cancelamento e inclusão de motorista no esquema", () => {
    const m = montarMdfe(lotacao);
    const comum = { ambiente: "homologacao" as const, uf: "GO", chave: m.chave, documento: "11444777000161", quando };
    const enc = eventoEncerramentoMdfe({ ...comum, protocolo: "952260000012345", data: "2026-12-18", ufEncerramento: "MG", codigoMunicipio: "3170206" }, chaves);
    const canc = eventoCancelamentoMdfe({ ...comum, protocolo: "952260000012345", justificativa: "Viagem desmarcada pelo cliente" }, chaves);
    const cond = eventoInclusaoCondutorMdfe({ ...comum, sequencia: 2, nome: "Pedro Souza", cpf: "39053344705" }, chaves);
    for (const ev of [enc, canc, cond]) {
      expect(validar(ev.xml, "eventoMDFe_v3.00.xsd")).toBe("ok");
      expect(assinaturaConfere(ev.xml)).toBe(true);
    }
    expect(validar(trecho(enc.xml, "evEncMDFe"), "evEncMDFe_v3.00.xsd")).toBe("ok");
    expect(validar(trecho(canc.xml, "evCancMDFe"), "evCancMDFe_v3.00.xsd")).toBe("ok");
    expect(validar(trecho(cond.xml, "evIncCondutorMDFe"), "evIncCondutorMDFe_v3.00.xsd")).toBe("ok");
    expect(enc.id).toBe(`ID110112${m.chave}001`);
    expect(cond.id).toBe(`ID110114${m.chave}002`);
    expect(enc.xml).toContain("<cOrgao>52</cOrgao>");
    expect(enc.xml).toContain("<dtEnc>2026-12-18</dtEnc><cUF>31</cUF><cMun>3170206</cMun>");
    expect(() => eventoEncerramentoMdfe({ ...comum, protocolo: "952260000012345", data: "2026-12-18", ufEncerramento: "SP", codigoMunicipio: "3170206" }, chaves)).toThrow(/Município/);
    expect(() => eventoCancelamentoMdfe({ ...comum, protocolo: "952260000012345", justificativa: "curta" }, chaves)).toThrow(/15 a 255/);
  });

  it("rejeição por MDF-e não encerrado traz a chave e o protocolo que bloqueiam", () => {
    const k = montarMdfe(lotacao).chave;
    expect(mdfeCitadoNaRejeicao(`Rejeicao: Existe MDF-e nao encerrado para esta placa, tipo de emitente e UF descarregamento [chMDFe: ${k}][nProt:952260000012345]`)).toEqual({ chave: k, protocolo: "952260000012345" });
    expect(mdfeCitadoNaRejeicao("Rejeicao: Falha no schema XML")).toBeNull();
  });
});

describe("SOAP com o autorizador do MDF-e (servidor local)", () => {
  let servidor: https.Server;
  let conexao: ConexaoSefazMdfe;
  let modo: "autoriza" | "nao_encerrado" | "esquema" | "evento_duplicado" = "autoriza";
  const recebidos: { url: string; acao: string; corpo: string }[] = [];
  const NS = 'xmlns="http://www.portalfiscal.inf.br/mdfe"';
  const resposta = (corpo: string) =>
    `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><mdfeRecepcaoResult xmlns="http://www.portalfiscal.inf.br/mdfe/wsdl/X">${corpo}</mdfeRecepcaoResult></soap:Body></soap:Envelope>`;
  const prot = (chave: string, cStat = "100", xMotivo = "Autorizado o uso do MDF-e") =>
    `<protMDFe versao="3.00"><infProt Id="MDFe952260000012345"><tpAmb>2</tpAmb><verAplic>RS20261201</verAplic><chMDFe>${chave}</chMDFe><dhRecbto>2026-12-17T10:00:05-03:00</dhRecbto>` +
    `${cStat === "100" ? "<nProt>952260000012345</nProt><digVal>qjK4Sg+MZ5rgk1kZ8qCw3GQXy5o=</digVal>" : ""}<cStat>${cStat}</cStat><xMotivo>${xMotivo}</xMotivo></infProt></protMDFe>`;
  const retEvento = (chave: string, tp: string, seq: string, cStat = "135") =>
    `<retEventoMDFe ${NS} versao="3.00"><infEvento><tpAmb>2</tpAmb><verAplic>RS20261201</verAplic><cOrgao>52</cOrgao><cStat>${cStat}</cStat>` +
    `<xMotivo>${cStat === "135" ? "Evento registrado e vinculado a MDF-e" : "Rejeicao: Duplicidade de evento"}</xMotivo>` +
    (cStat === "135"
      ? `<chMDFe>${chave}</chMDFe><tpEvento>${tp}</tpEvento><xEvento>Encerramento</xEvento><nSeqEvento>${seq}</nSeqEvento><dhRegEvento>2026-12-18T11:00:00-03:00</dhRegEvento><nProt>952260000099999</nProt>`
      : "") +
    "</infEvento></retEventoMDFe>";
  let ultimoEvento = "";

  beforeAll(async () => {
    const pSrv = par();
    const cSrv = cert(pSrv, "localhost", { p: pAc, c: ac.c }, "localhost");
    servidor = https.createServer({ key: pSrv.pem, cert: cSrv.pem, ca: [ac.pem], requestCert: true, rejectUnauthorized: true }, (req, res) => {
      let corpo = "";
      req.on("data", (d) => (corpo += d));
      req.on("end", () => {
        const acao = /action="([^"]+)"/.exec(String(req.headers["content-type"]))?.[1] ?? "";
        recebidos.push({ url: req.url ?? "", acao, corpo });
        res.writeHead(200, { "Content-Type": "application/soap+xml; charset=utf-8" });
        const cab = "<tpAmb>2</tpAmb><cUF>52</cUF><verAplic>RS20261201</verAplic>";
        if (req.url === "/recepcao") {
          const b64 = /<mdfeDadosMsg[^>]*>([^<]+)<\/mdfeDadosMsg>/.exec(corpo)?.[1] ?? "";
          const xml = gunzipSync(Buffer.from(b64, "base64")).toString("utf8");
          const chave = /Id="MDFe(\d{44})"/.exec(xml)?.[1] ?? "";
          if (modo === "esquema") return res.end(resposta(`<retMDFe ${NS} versao="3.00">${cab}<cStat>215</cStat><xMotivo>Rejeicao: Falha no schema XML</xMotivo></retMDFe>`));
          const p =
            modo === "nao_encerrado"
              ? prot(chave, "611", `Rejeicao: Existe MDF-e nao encerrado para esta placa, tipo de emitente e UF descarregamento [chMDFe:${chave}][nProt:952260000000001]`)
              : prot(chave);
          return res.end(resposta(`<retMDFe ${NS} versao="3.00">${cab}<cStat>104</cStat><xMotivo>ok</xMotivo>${p}</retMDFe>`));
        }
        const chave = /<chMDFe>(\d{44})<\/chMDFe>/.exec(corpo)?.[1] ?? "";
        if (req.url === "/consulta") {
          const proc = ultimoEvento
            ? `<procEventoMDFe versao="3.00">${ultimoEvento.replace(` ${NS}`, "")}${retEvento(chave, "110112", "1").replace(` ${NS}`, "")}</procEventoMDFe>`
            : "";
          return res.end(resposta(`<retConsSitMDFe ${NS} versao="3.00"><tpAmb>2</tpAmb><verAplic>RS20261201</verAplic><cStat>132</cStat><xMotivo>Encerramento de MDF-e homologado</xMotivo><cUF>52</cUF>${prot(chave)}${proc}</retConsSitMDFe>`));
        }
        if (req.url === "/status") return res.end(resposta(`<retConsStatServMDFe ${NS} versao="3.00">${cab}<cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo><dhRecbto>2026-12-17T10:00:05-03:00</dhRecbto><tMed>1</tMed></retConsStatServMDFe>`));
        if (req.url === "/naoEncerrados") {
          const k = montarMdfe(lotacao).chave;
          return res.end(resposta(`<retConsMDFeNaoEnc ${NS} versao="3.00"><tpAmb>2</tpAmb><verAplic>RS20261201</verAplic><cStat>111</cStat><xMotivo>Consulta nao encerrados localizou MDF-e</xMotivo><cUF>52</cUF><infMDFe><chMDFe>${k}</chMDFe><nProt>952260000012345</nProt></infMDFe></retConsMDFeNaoEnc>`));
        }
        if (req.url === "/evento") {
          const ev = /<eventoMDFe[\s\S]*<\/eventoMDFe>/.exec(corpo)![0];
          const tp = /<tpEvento>(\d+)<\/tpEvento>/.exec(corpo)?.[1] ?? "";
          const seq = /<nSeqEvento>(\d+)<\/nSeqEvento>/.exec(corpo)?.[1] ?? "";
          if (modo === "evento_duplicado") return res.end(resposta(retEvento(chave, tp, seq, "631")));
          ultimoEvento = ev;
          return res.end(resposta(retEvento(chave, tp, seq)));
        }
        res.end("?");
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
    const porta = (servidor.address() as AddressInfo).port;
    conexao = { ambiente: "homologacao", credencial: { chave: pEmp.pem, certificados: [cEmp.pem] }, base: `https://localhost:${porta}`, ca: [ac.pem] };
  });
  afterAll(() => servidor?.close());

  it("recepção síncrona: XML compactado em Base64, protocolo 100 e mdfeProc válido no esquema", async () => {
    modo = "autoriza";
    const m = mdfeAssinado(lotacao, chaves);
    const r = await enviarMdfe(conexao, m.xml, m.chave);
    expect(r.tipo).toBe("protocolo");
    if (r.tipo !== "protocolo") return;
    expect(r.protocolo).toMatchObject({ chave: m.chave, cStat: "100", protocolo: "952260000012345" });
    const ultimo = recebidos.at(-1)!;
    expect(ultimo.acao).toBe("http://www.portalfiscal.inf.br/mdfe/wsdl/MDFeRecepcaoSinc/mdfeRecepcao");
    expect(ultimo.corpo).toContain('<mdfeDadosMsg xmlns="http://www.portalfiscal.inf.br/mdfe/wsdl/MDFeRecepcaoSinc">H4sI');
    expect(ultimo.corpo).not.toContain("mdfeCabecMsg");
    const proc = montarMdfeProc(m.xml, r.protocolo.xml!);
    expect(proc).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?><mdfeProc xmlns="http:\/\/www.portalfiscal.inf.br\/mdfe" versao="3.00"><MDFe><infMDFe/);
    expect(assinaturaConfere(proc)).toBe(true);
    if (temXmllint) expect(validar(proc, "procMDFe_v3.00.xsd")).toBe("ok");
    // DAMDFE do MDF-e autorizado (e a prévia sem valor fiscal)
    const { gerarDamdfe } = await import("@/lib/mdfe-emissao/damdfe");
    const pdf = await gerarDamdfe(proc);
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    if (process.env.DAMDFE_SAIDA) writeFileSync(process.env.DAMDFE_SAIDA, pdf);
    expect((await gerarDamdfe(m.xml, { situacao: "encerrado" })).subarray(0, 4).toString()).toBe("%PDF");
  });

  it("rejeição por MDF-e não encerrado e recusa de esquema chegam com o código da SEFAZ", async () => {
    const m = mdfeAssinado(lotacao, chaves);
    modo = "nao_encerrado";
    const r = await enviarMdfe(conexao, m.xml, m.chave);
    expect(r.tipo === "protocolo" && r.protocolo.cStat).toBe("611");
    expect(r.tipo === "protocolo" && mdfeCitadoNaRejeicao(r.protocolo.xMotivo)?.protocolo).toBe("952260000000001");
    modo = "esquema";
    expect(await enviarMdfe(conexao, m.xml, m.chave)).toEqual({ tipo: "rejeitado", cStat: "215", xMotivo: "Rejeicao: Falha no schema XML" });
  });

  it("consulta, status, não encerrados e eventos (com o evento já registrado achado na consulta)", async () => {
    modo = "autoriza";
    const m = montarMdfe(lotacao);
    expect((await statusServicoMdfe(conexao)).cStat).toBe("107");
    if (temXmllint) expect(validar(/<consStatServMDFe[\s\S]*<\/consStatServMDFe>/.exec(recebidos.at(-1)!.corpo)![0], "consStatServMDFe_v3.00.xsd")).toBe("ok");
    const ne = await consultarNaoEncerrados(conexao, "11.444.777/0001-61");
    expect(ne).toMatchObject({ cStat: "111", lista: [{ chave: m.chave, protocolo: "952260000012345" }] });
    expect(recebidos.at(-1)!.acao).toBe("http://www.portalfiscal.inf.br/mdfe/wsdl/MDFeConsNaoEnc/mdfeConsNaoEnc");
    if (temXmllint) expect(validar(/<consMDFeNaoEnc[\s\S]*<\/consMDFeNaoEnc>/.exec(recebidos.at(-1)!.corpo)![0], "consMDFeNaoEnc_v3.00.xsd")).toBe("ok");

    const enc = eventoEncerramentoMdfe(
      { ambiente: "homologacao", uf: "GO", chave: m.chave, documento: "11444777000161", quando, protocolo: "952260000012345", data: "2026-12-18", ufEncerramento: "MG", codigoMunicipio: "3170206" },
      chaves,
    );
    const re = await enviarEventoMdfe(conexao, enc.xml);
    expect(re).toMatchObject({ cStat: "135", protocolo: "952260000099999" });
    expect(recebidos.at(-1)!.acao).toBe("http://www.portalfiscal.inf.br/mdfe/wsdl/MDFeRecepcaoEvento/mdfeRecepcaoEvento");
    const proc = montarProcEventoMdfe(enc.xml, re.xml!);
    if (temXmllint) expect(validar(proc, "procEventoMDFe_v3.00.xsd")).toBe("ok");

    modo = "evento_duplicado";
    expect((await enviarEventoMdfe(conexao, enc.xml)).cStat).toBe("631");
    const sit = await consultarMdfe(conexao, m.chave);
    expect(sit.cStat).toBe("132");
    if (temXmllint) expect(validar(/<consSitMDFe[\s\S]*<\/consSitMDFe>/.exec(recebidos.at(-1)!.corpo)![0], "consSitMDFe_v3.00.xsd")).toBe("ok");
    const ja = eventoMdfeRegistrado(sit.eventos, "110112", 1);
    expect(ja?.retorno.protocolo).toBe("952260000099999");
    expect(eventoMdfeRegistrado(sit.eventos, "110111", 1)).toBeNull();
    if (temXmllint) expect(validar(ja!.proc, "procEventoMDFe_v3.00.xsd")).toBe("ok");
  });
});
