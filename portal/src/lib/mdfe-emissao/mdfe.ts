import { dvChave } from "@/lib/fiscal/chave";
import { CODIGO_UF } from "@/lib/notas-automaticas/nfe";
import { assinatura, textoLeiaute, textoXml, type ChavesAssinatura } from "@/lib/fiscal/xml-assinatura";
import { dataHoraUf, fusoDaUf } from "@/lib/nfe-emissao/calculo";
import { VERSAO_APLICATIVO } from "@/lib/nfe-emissao/nfe";
import { AUTORIZADOR_MDFE, NS_MDFE, VERSAO_MDFE } from "./sefaz";
import { percursoValido, type EntradaMdfe, type PessoaMdfe, type VeiculoMdfe } from "./tipos";

export { NS_MDFE, VERSAO_MDFE };

/**
 * MDF-e modelo 58, versão 3.00, modal rodoviário, do prestador de serviço de
 * transporte (tpEmit = 1) com os CT-e da viagem (pacote de esquemas
 * PL_MDFe_300b da NT 2025.001). O XML sai na forma canônica (sem espaços
 * entre os elementos), assinado no infMDFe (RSA-SHA1, C14N), com o QR Code
 * no infMDFeSupl.
 *
 * Regras do MOC 3.00b (Anexo I) e da NT 2025.001 seguidas aqui:
 *  - prestador de serviço informa só CT-e (638) e o seguro completo:
 *    seguradora, CNPJ, apólice e averbação (698/699);
 *  - contratantes (tomadores dos CT-e) no infANTT (578);
 *  - produto predominante sempre (725); na carga lotação (um só documento),
 *    o NCM (301), os CEPs de carregamento e descarga (726) e o pagamento do
 *    frete (302);
 *  - tipo de transportador e proprietário não vão (frota própria: 745);
 *  - CIOT no infANTT, obrigatório para a transportadora desde 23/11/2026
 *    (NT 2026.001, rejeição 684); vale-pedágio obrigatório (IDVPO no nCompra,
 *    TAG ou leitura de placa) com a categoria de eixos (731);
 *  - percurso na ordem da viagem, pelas divisas (663).
 */

const tx = (nome: string, valor: string | null | undefined, max: number) => {
  if (valor == null) return "";
  const t = textoLeiaute(valor, max);
  return t ? `<${nome}>${textoXml(t)}</${nome}>` : "";
};
const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
const doc = (v: string) => v.toUpperCase().replace(/[^0-9A-Z]/g, "");

/** Valor com 2 casas (TDec_1302): "0", "0.50", "1234.56". */
function v2(v: string): string {
  if (!/^\d+(\.\d{1,2})?$/.test(v)) throw new Error(`Valor inválido (${v}).`);
  const [i, d = ""] = v.split(".");
  const inteiro = i.replace(/^0+(?=\d)/, "");
  const r = `${inteiro}.${d.padEnd(2, "0")}`;
  return r === "0.00" ? "0.00" : r;
}

/** Peso com 4 casas (TDec_1104). */
function v4(v: string): string {
  if (!/^\d+(\.\d{1,4})?$/.test(v)) throw new Error(`Peso inválido (${v}).`);
  const [i, d = ""] = v.split(".");
  return `${i.replace(/^0+(?=\d)/, "")}.${d.padEnd(4, "0")}`;
}

/** Chave de acesso do MDF-e (44 posições), com o dígito verificador. */
export function chaveMdfe(p: { uf: string; emitidoEm: Date; documento: string; serie: number; numero: number; tipoEmissao?: number; codigoNumerico: string }): string {
  const cuf = CODIGO_UF[p.uf.toUpperCase()];
  if (!cuf) throw new Error(`UF do emitente inválida (${p.uf}).`);
  const local = dataHoraUf(p.emitidoEm, p.uf);
  const aamm = local.slice(2, 4) + local.slice(5, 7);
  const d = doc(p.documento).padStart(14, "0");
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(d)) throw new Error("CNPJ/CPF do emitente inválido.");
  if (!/^\d{8}$/.test(p.codigoNumerico)) throw new Error("Código numérico do MDF-e inválido.");
  if (!Number.isInteger(p.serie) || p.serie < 0 || p.serie > 999) throw new Error("Série do MDF-e inválida.");
  if (!Number.isInteger(p.numero) || p.numero < 1 || p.numero > 999999999) throw new Error("Número do MDF-e inválido.");
  const base = `${cuf}${aamm}${d}58${String(p.serie).padStart(3, "0")}${String(p.numero).padStart(9, "0")}${p.tipoEmissao ?? 1}${p.codigoNumerico}`;
  return base + dvChave(base);
}

/** Início da viagem digitado na hora local ("AAAA-MM-DDTHH:MM") no formato do leiaute, com o fuso da UF. */
export function inicioViagemUtc(local: string, uf: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) throw new Error("Início da viagem inválido.");
  return `${local}:00${fusoDaUf(uf)}`;
}

function pessoa(p: PessoaMdfe): string {
  const d = doc(p.documento);
  return p.tipo === "cpf" || d.length === 11 ? `<CPF>${d.padStart(11, "0")}</CPF>` : `<CNPJ>${d.padStart(14, "0")}</CNPJ>`;
}

/** Dono do veículo de terceiro: CPF/CNPJ, RNTRC, nome, IE, UF e tipo. */
function proprietarioXml(v: VeiculoMdfe): string {
  const p = v.prop;
  if (!p) return "";
  const cpf = p.tipo === "cpf";
  if (!(cpf ? /^\d{11}$/ : /^[0-9A-Z]{12}\d{2}$/).test(p.documento)) throw new Error(`Dono do veículo ${v.placa}: CPF ou CNPJ inválido.`);
  if (!/^\d{8}$/.test(p.rntrc)) throw new Error(`Dono do veículo ${v.placa}: RNTRC inválido.`);
  if (!/^[A-Z]{2}$/.test(p.uf) || !["0", "1", "2"].includes(p.tipoProp)) throw new Error(`Dono do veículo ${v.placa}: complete o estado e o tipo.`);
  return (
    "<prop>" +
    (cpf ? `<CPF>${p.documento}</CPF>` : `<CNPJ>${p.documento}</CNPJ>`) +
    `<RNTRC>${p.rntrc}</RNTRC>` +
    tx("xNome", p.nome, 60) +
    `<IE>${p.ie ?? ""}</IE>` +
    `<UF>${p.uf}</UF>` +
    `<tpProp>${p.tipoProp}</tpProp>` +
    "</prop>"
  );
}

function veiculoXml(tag: "veicTracao" | "veicReboque", v: VeiculoMdfe, extra: { condutores?: string; tipoRodado?: string }): string {
  const inteiro = (n: number | null, max: number) => (n == null ? null : String(Math.max(0, Math.min(max, Math.round(n)))));
  const cap = inteiro(v.capacidadeKg, 999999);
  const m3 = inteiro(v.capacidadeM3, 999);
  return (
    `<${tag}>` +
    `<placa>${v.placa}</placa>` +
    (digitos(v.renavam) ? `<RENAVAM>${digitos(v.renavam)}</RENAVAM>` : "") +
    `<tara>${inteiro(v.taraKg, 999999)}</tara>` +
    (cap != null ? `<capKG>${cap}</capKG>` : tag === "veicReboque" ? "<capKG>0</capKG>" : "") +
    (m3 != null ? `<capM3>${m3}</capM3>` : "") +
    proprietarioXml(v) +
    (extra.condutores ?? "") +
    (extra.tipoRodado ? `<tpRod>${extra.tipoRodado}</tpRod>` : "") +
    `<tpCar>${v.tipoCarroceria}</tpCar>` +
    (v.uf ? `<UF>${v.uf}</UF>` : "") +
    `</${tag}>`
  );
}

export interface MdfeMontado {
  chave: string;
  id: string;
  filhos: string;
  canonico: string;
  qrCode: string;
}

/** Monta o infMDFe (forma canônica) e o QR Code, conferindo as regras que dependem só dos dados. */
export function montarMdfe(e: EntradaMdfe): MdfeMontado {
  const em = e.emitente;
  const uf = em.endereco.uf;
  const homologacao = e.ambiente === "homologacao";
  if (!CODIGO_UF[uf]) throw new Error(`UF do emitente inválida (${uf}).`);
  if (!/^\d{8}$/.test(e.rntrc)) throw new Error("RNTRC da transportadora inválido.");
  if (!e.descarga.length || e.descarga.some((d) => !d.ctes.length)) throw new Error("Informe os CT-e da viagem.");
  if (!e.carregamento.length || e.carregamento.length > 50) throw new Error("Municípios de carregamento: de 1 a 50.");
  if (!percursoValido(e.ufInicio, e.ufFim, e.percurso)) throw new Error(`Percurso de ${e.ufInicio} para ${e.ufFim} inválido: siga as divisas, na ordem da viagem.`);
  if (!e.condutores.length || e.condutores.length > 10) throw new Error("Informe de 1 a 10 motoristas.");
  if (e.reboques.length > 3) throw new Error("No máximo 3 carretas.");
  if (!e.seguro.averbacoes.length) throw new Error("Informe a averbação do seguro da carga.");
  const ctes = e.descarga.flatMap((d) => d.ctes);
  if (ctes.some((k) => !/^\d{6}[0-9A-Z]{12}\d{26}$/.test(k) || k.slice(20, 22) !== "57")) throw new Error("Chave de CT-e inválida.");
  if (new Set(ctes).size !== ctes.length) throw new Error("CT-e repetido no MDF-e.");
  const lotacao = ctes.length === 1;
  if (lotacao && (!e.produto.lotacao || !/^\d{8}$/.test(e.produto.ncm ?? "") || !e.pagamento)) {
    throw new Error("Carga lotação: faltam o NCM, os CEPs de carregamento e descarga ou o pagamento do frete.");
  }

  const chave = chaveMdfe({ uf, emitidoEm: e.emitidoEm, documento: em.documento, serie: e.serie, numero: e.numero, codigoNumerico: e.codigoNumerico });
  const id = `MDFe${chave}`;

  const ide =
    "<ide>" +
    `<cUF>${CODIGO_UF[uf]}</cUF><tpAmb>${homologacao ? 2 : 1}</tpAmb><tpEmit>1</tpEmit><mod>58</mod>` +
    `<serie>${e.serie}</serie><nMDF>${e.numero}</nMDF><cMDF>${e.codigoNumerico}</cMDF><cDV>${chave.slice(-1)}</cDV>` +
    `<modal>1</modal><dhEmi>${dataHoraUf(e.emitidoEm, uf)}</dhEmi><tpEmis>1</tpEmis><procEmi>0</procEmi><verProc>${VERSAO_APLICATIVO}</verProc>` +
    `<UFIni>${e.ufInicio}</UFIni><UFFim>${e.ufFim}</UFFim>` +
    e.carregamento.map((m) => `<infMunCarrega><cMunCarrega>${m.codigoMunicipio}</cMunCarrega>${tx("xMunCarrega", m.municipio, 60)}</infMunCarrega>`).join("") +
    e.percurso.map((p) => `<infPercurso><UFPer>${p}</UFPer></infPercurso>`).join("") +
    (e.inicioViagem ? `<dhIniViagem>${inicioViagemUtc(e.inicioViagem, e.ufInicio)}</dhIniViagem>` : "") +
    "</ide>";

  const cep = digitos(em.endereco.cep);
  const fone = digitos(em.endereco.telefone);
  const emit =
    "<emit>" +
    pessoa(em) +
    `<IE>${digitos(em.inscricaoEstadual)}</IE>` +
    tx("xNome", em.nome, 60) +
    tx("xFant", em.fantasia, 60) +
    "<enderEmit>" +
    tx("xLgr", em.endereco.logradouro, 60) +
    tx("nro", em.endereco.numero || "SN", 60) +
    tx("xCpl", em.endereco.complemento, 60) +
    tx("xBairro", em.endereco.bairro, 60) +
    `<cMun>${em.endereco.codigoMunicipio}</cMun>` +
    tx("xMun", em.endereco.municipio, 60) +
    (cep.length === 8 ? `<CEP>${cep}</CEP>` : "") +
    `<UF>${uf}</UF>` +
    (fone.length >= 7 && fone.length <= 12 ? `<fone>${fone}</fone>` : "") +
    "</enderEmit>" +
    "</emit>";

  const contratantes = e.contratantes.map((c) => `<infContratante>${tx("xNome", c.nome, 60)}${pessoa(c)}</infContratante>`).join("");
  let pagamento = "";
  if (e.pagamento) {
    const p = e.pagamento;
    const valor = v2(p.valor);
    const banco =
      p.banco.tipo === "pix"
        ? tx("PIX", p.banco.pix, 60)
        : p.banco.tipo === "banco"
          ? `<codBanco>${digitos(p.banco.banco)}</codBanco><codAgencia>${digitos(p.banco.agencia)}</codAgencia>`
          : `<CNPJIPEF>${doc(p.banco.cnpj)}</CNPJIPEF>`;
    if (p.forma === "prazo" && !/^\d{4}-\d{2}-\d{2}$/.test(p.vencimento ?? "")) throw new Error("Frete a prazo sem vencimento.");
    pagamento =
      "<infPag>" +
      tx("xNome", p.responsavel.nome, 60) +
      pessoa(p.responsavel) +
      `<Comp><tpComp>04</tpComp><vComp>${valor}</vComp></Comp>` +
      `<vContrato>${valor}</vContrato>` +
      `<indPag>${p.forma === "prazo" ? 1 : 0}</indPag>` +
      (p.forma === "prazo" ? `<infPrazo><nParcela>001</nParcela><dVenc>${p.vencimento}</dVenc><vParcela>${valor}</vParcela></infPrazo>` : "") +
      `<infBanc>${banco}</infBanc>` +
      "</infPag>";
  }
  // CIOT (NT 2026.001) e vale-pedágio obrigatório: logo depois do RNTRC, na ordem do leiaute
  const ciot = (e.ciot ?? [])
    .map((c) => {
      if (!/^\d{12}$/.test(c.codigo)) throw new Error(`CIOT ${c.codigo} inválido: são 12 números.`);
      return `<infCIOT><CIOT>${c.codigo}</CIOT>${pessoa({ tipo: c.tipo, documento: c.documento, nome: "" })}</infCIOT>`;
    })
    .join("");
  let valePed = "";
  if (e.valePedagio?.dispositivos.length) {
    const vp = e.valePedagio;
    if (!/^(02|04|06|07|08|10|11|12|13|14)$/.test(vp.categoria)) throw new Error("Escolha a categoria do veículo (eixos) do vale-pedágio.");
    valePed =
      "<valePed>" +
      vp.dispositivos
        .map((d) => {
          if (d.idvpo && !/^\d{1,20}$/.test(d.idvpo)) throw new Error("Identificador do vale-pedágio (IDVPO) inválido: até 20 números.");
          const pg = d.pagador ? (d.pagador.tipo === "cpf" ? `<CPFPg>${doc(d.pagador.documento)}</CPFPg>` : `<CNPJPg>${doc(d.pagador.documento)}</CNPJPg>`) : "";
          return (
            "<disp>" +
            `<CNPJForn>${doc(d.fornecedorCnpj)}</CNPJForn>` +
            pg +
            (d.idvpo ? `<nCompra>${d.idvpo}</nCompra>` : "") +
            `<vValePed>${v2(d.valor)}</vValePed>` +
            (d.tipo ? `<tpValePed>${d.tipo}</tpValePed>` : "") +
            "</disp>"
          );
        })
        .join("") +
      `<categCombVeic>${vp.categoria}</categCombVeic>` +
      "</valePed>";
  }
  const condutores = e.condutores
    .map((c) => {
      if (!/^\d{11}$/.test(c.cpf)) throw new Error(`CPF do motorista ${c.nome} inválido.`);
      return `<condutor>${tx("xNome", c.nome, 60)}<CPF>${c.cpf}</CPF></condutor>`;
    })
    .join("");
  const rodo =
    "<rodo>" +
    `<infANTT><RNTRC>${e.rntrc}</RNTRC>${ciot}${valePed}${contratantes}${pagamento}</infANTT>` +
    veiculoXml("veicTracao", e.veiculo, { condutores, tipoRodado: e.veiculo.tipoRodado }) +
    e.reboques.map((r) => veiculoXml("veicReboque", r, {})).join("") +
    "</rodo>";

  const infDoc =
    "<infDoc>" +
    e.descarga
      .map((d) => `<infMunDescarga><cMunDescarga>${d.codigoMunicipio}</cMunDescarga>${tx("xMunDescarga", d.municipio, 60)}${d.ctes.map((k) => `<infCTe><chCTe>${k}</chCTe></infCTe>`).join("")}</infMunDescarga>`)
      .join("") +
    "</infDoc>";

  const seg =
    "<seg>" +
    `<infResp><respSeg>1</respSeg>${pessoa(em)}</infResp>` +
    `<infSeg>${tx("xSeg", e.seguro.seguradora.nome, 30)}<CNPJ>${doc(e.seguro.seguradora.cnpj)}</CNPJ></infSeg>` +
    tx("nApol", e.seguro.apolice, 20) +
    e.seguro.averbacoes.map((a) => tx("nAver", a, 40)).join("") +
    "</seg>";

  const pr = e.produto;
  const prodPred =
    "<prodPred>" +
    `<tpCarga>${pr.tipoCarga}</tpCarga>` +
    tx("xProd", pr.descricao, 120) +
    (pr.ncm && /^(\d{2}|\d{8})$/.test(pr.ncm) ? `<NCM>${pr.ncm}</NCM>` : "") +
    (lotacao && pr.lotacao
      ? `<infLotacao><infLocalCarrega><CEP>${pr.lotacao.cepCarregamento}</CEP></infLocalCarrega><infLocalDescarrega><CEP>${pr.lotacao.cepDescarga}</CEP></infLocalDescarrega></infLotacao>`
      : "") +
    "</prodPred>";

  const tot = `<tot><qCTe>${ctes.length}</qCTe><vCarga>${v2(e.totais.valorCarga)}</vCarga><cUnid>01</cUnid><qCarga>${v4(e.totais.pesoKg)}</qCarga></tot>`;
  const aut = (e.autorizadosXml ?? []).slice(0, 10).map((d) => `<autXML>${pessoa({ tipo: "cnpj", documento: d, nome: "" })}</autXML>`).join("");
  const obs = e.observacoes ? textoLeiaute(e.observacoes, 5000) : "";
  const adic = obs ? `<infAdic><infCpl>${textoXml(obs)}</infCpl></infAdic>` : "";
  const rt = e.responsavelTecnico
    ? `<infRespTec><CNPJ>${doc(e.responsavelTecnico.cnpj)}</CNPJ>${tx("xContato", e.responsavelTecnico.contato, 60)}<email>${textoXml(e.responsavelTecnico.email.slice(0, 60))}</email><fone>${e.responsavelTecnico.telefone}</fone></infRespTec>`
    : "";

  const filhos = ide + emit + `<infModal versaoModal="${VERSAO_MDFE}">${rodo}</infModal>` + infDoc + seg + prodPred + tot + aut + adic + rt;
  const qrCode = `${AUTORIZADOR_MDFE.qrCode}?chMDFe=${chave}&tpAmb=${homologacao ? 2 : 1}`;
  return { chave, id, filhos, canonico: `<infMDFe xmlns="${NS_MDFE}" Id="${id}" versao="${VERSAO_MDFE}">${filhos}</infMDFe>`, qrCode };
}

/** MDF-e assinado, pronto para a recepção síncrona. */
export function mdfeAssinado(e: EntradaMdfe, chaves: ChavesAssinatura): MdfeMontado & { xml: string } {
  const m = montarMdfe(e);
  return {
    ...m,
    xml:
      `<MDFe xmlns="${NS_MDFE}"><infMDFe Id="${m.id}" versao="${VERSAO_MDFE}">${m.filhos}</infMDFe>` +
      `<infMDFeSupl><qrCodMDFe>${textoXml(m.qrCode)}</qrCodMDFe></infMDFeSupl>` +
      `${assinatura(m.canonico, m.id, chaves)}</MDFe>`,
  };
}
