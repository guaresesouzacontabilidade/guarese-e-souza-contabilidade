import { CODIGO_UF } from "@/lib/notas-automaticas/nfe";
import { assinatura, textoLeiaute, textoXml, type ChavesAssinatura } from "@/lib/fiscal/xml-assinatura";
import { dataHoraUf } from "@/lib/nfe-emissao/calculo";
import { NS_MDFE, VERSAO_MDFE } from "./sefaz";
import type { AmbienteMdfe } from "./tipos";

/**
 * Eventos do MDF-e emitido pela empresa (esquemas evEncMDFe, evCancMDFe e
 * evIncCondutorMDFe 3.00), enviados um a um ao autorizador do MDF-e (SVRS):
 *  - 110112 Encerramento: quando a viagem termina, com o município e a data
 *    (obrigatório: MDF-e aberto bloqueia o próximo da mesma placa);
 *  - 110111 Cancelamento: com o protocolo e a justificativa (15 a 255
 *    caracteres), até 24 horas depois da autorização e antes de encerrar;
 *  - 110114 Inclusão de condutor: troca ou acréscimo de motorista na viagem.
 * O Id é "ID" + tipo + chave + sequência (3 dígitos); cOrgao é a UF do emitente.
 */

export const TIPO_EVENTO_MDFE = { encerramento: "110112", cancelamento: "110111", inclusao_condutor: "110114" } as const;

interface Comum {
  ambiente: AmbienteMdfe;
  /** UF do emitente */
  uf: string;
  chave: string;
  /** CNPJ ou CPF do emitente */
  documento: string;
  quando: Date;
}

function evento(p: Comum & { tipo: string; sequencia: number; detalhe: string }, chaves: ChavesAssinatura) {
  if (!/^\d{6}[0-9A-Z]{12}\d{26}$/.test(p.chave) || p.chave.slice(20, 22) !== "58") throw new Error("Chave de acesso do MDF-e inválida.");
  const cuf = CODIGO_UF[p.uf.toUpperCase()];
  if (!cuf) throw new Error(`UF inválida (${p.uf}).`);
  const doc = p.documento.toUpperCase().replace(/[^0-9A-Z]/g, "");
  const autor = doc.length === 11 ? `<CPF>${doc}</CPF>` : `<CNPJ>${doc.padStart(14, "0")}</CNPJ>`;
  if (!Number.isInteger(p.sequencia) || p.sequencia < 1 || p.sequencia > 99) throw new Error("Sequência do evento inválida (1 a 99).");
  const id = `ID${p.tipo}${p.chave}${String(p.sequencia).padStart(3, "0")}`;
  const filhos =
    `<cOrgao>${cuf}</cOrgao><tpAmb>${p.ambiente === "producao" ? 1 : 2}</tpAmb>${autor}<chMDFe>${p.chave}</chMDFe>` +
    `<dhEvento>${dataHoraUf(p.quando, p.uf)}</dhEvento><tpEvento>${p.tipo}</tpEvento><nSeqEvento>${p.sequencia}</nSeqEvento>` +
    `<detEvento versaoEvento="${VERSAO_MDFE}">${p.detalhe}</detEvento>`;
  const canonico = `<infEvento xmlns="${NS_MDFE}" Id="${id}">${filhos}</infEvento>`;
  return {
    id,
    xml: `<eventoMDFe xmlns="${NS_MDFE}" versao="${VERSAO_MDFE}"><infEvento Id="${id}">${filhos}</infEvento>${assinatura(canonico, id, chaves)}</eventoMDFe>`,
  };
}

const protocoloValido = (v: string) => {
  if (!/^\d{15}$/.test(v)) throw new Error("Protocolo de autorização do MDF-e inválido.");
  return v;
};

export function eventoEncerramentoMdfe(
  p: Comum & { protocolo: string; data: string; ufEncerramento: string; codigoMunicipio: string },
  chaves: ChavesAssinatura,
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.data)) throw new Error("Data do encerramento inválida.");
  const cufEnc = CODIGO_UF[p.ufEncerramento.toUpperCase()];
  if (!cufEnc || !/^\d{7}$/.test(p.codigoMunicipio) || p.codigoMunicipio.slice(0, 2) !== cufEnc) throw new Error("Município de encerramento inválido.");
  return evento(
    {
      ...p,
      tipo: TIPO_EVENTO_MDFE.encerramento,
      sequencia: 1,
      detalhe:
        `<evEncMDFe><descEvento>Encerramento</descEvento><nProt>${protocoloValido(p.protocolo)}</nProt>` +
        `<dtEnc>${p.data}</dtEnc><cUF>${cufEnc}</cUF><cMun>${p.codigoMunicipio}</cMun></evEncMDFe>`,
    },
    chaves,
  );
}

export function eventoCancelamentoMdfe(p: Comum & { protocolo: string; justificativa: string }, chaves: ChavesAssinatura) {
  const just = textoLeiaute(p.justificativa, 255);
  if (just.length < 15) throw new Error("Explique o motivo do cancelamento (de 15 a 255 caracteres).");
  return evento(
    {
      ...p,
      tipo: TIPO_EVENTO_MDFE.cancelamento,
      sequencia: 1,
      detalhe: `<evCancMDFe><descEvento>Cancelamento</descEvento><nProt>${protocoloValido(p.protocolo)}</nProt><xJust>${textoXml(just)}</xJust></evCancMDFe>`,
    },
    chaves,
  );
}

export function eventoInclusaoCondutorMdfe(p: Comum & { sequencia: number; nome: string; cpf: string }, chaves: ChavesAssinatura) {
  if (!/^\d{11}$/.test(p.cpf)) throw new Error("CPF do motorista inválido.");
  const nome = textoLeiaute(p.nome, 60);
  if (nome.length < 2) throw new Error("Nome do motorista inválido.");
  return evento(
    {
      ...p,
      tipo: TIPO_EVENTO_MDFE.inclusao_condutor,
      detalhe: `<evIncCondutorMDFe><descEvento>Inclusao Condutor</descEvento><condutor><xNome>${textoXml(nome)}</xNome><CPF>${p.cpf}</CPF></condutor></evIncCondutorMDFe>`,
    },
    chaves,
  );
}
