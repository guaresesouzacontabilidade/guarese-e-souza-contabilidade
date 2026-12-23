/**
 * CIOT gerado direto na ANTT (web service PEF, "CIOT para Todos"), conforme o
 * Documento de Contrato de Serviço do PEF v1.2 (18/05/2026).
 *
 * A transportadora (ETC com mais de 3 veículos) só gera o CIOT direto quando
 * ela mesma faz o transporte, com veículos da frota dela no RNTRC (regras B15,
 * B20 e B115). Com autônomo, cooperativa ou transportadora equiparada, o CIOT
 * sai por instituição de pagamento. Aqui fica a montagem da mensagem (sem
 * rede), para conferir e testar.
 */

export type AmbienteCiot = "homologacao" | "producao";

export const TIPOS_CARGA_CIOT = [
  { valor: "1", rotulo: "Granel sólido" },
  { valor: "2", rotulo: "Granel líquido" },
  { valor: "3", rotulo: "Frigorificada ou aquecida" },
  { valor: "4", rotulo: "Conteinerizada" },
  { valor: "5", rotulo: "Carga geral" },
  { valor: "6", rotulo: "Neogranel" },
  { valor: "7", rotulo: "Perigosa (granel sólido)" },
  { valor: "8", rotulo: "Perigosa (granel líquido)" },
  { valor: "9", rotulo: "Perigosa (frigorificada ou aquecida)" },
  { valor: "10", rotulo: "Perigosa (conteinerizada)" },
  { valor: "11", rotulo: "Perigosa (carga geral)" },
  { valor: "12", rotulo: "Granel pressurizada" },
];

/** Como o cliente paga o frete à transportadora (cartão pré-pago é só para instituição de pagamento: regra B118). */
export const TIPOS_PAGAMENTO_CIOT = [
  { valor: "6", rotulo: "Pix" },
  { valor: "2", rotulo: "Conta corrente" },
  { valor: "3", rotulo: "Conta poupança" },
  { valor: "4", rotulo: "Conta de pagamento" },
  { valor: "5", rotulo: "Outros (boleto, dinheiro)" },
];

export interface VeiculoCiot {
  placa: string;
  /** Caminhão (automotor) ou carreta (implemento) */
  automotor: boolean;
  /** O automotor é cavalo-trator (exige ao menos uma carreta: regra B117) */
  cavalo?: boolean;
  eixos: number;
}

export interface EntradaCiot {
  /** Identificador de 12 números obtido no gerador da ANTT */
  idOperacao: string;
  /** A transportadora (contratada), dona do certificado */
  contratado: { documento: string; rntrc: string };
  /** Quem paga o frete */
  contratante: { documento: string };
  destinatario: { documento: string };
  valorFrete: number;
  /** Momento da declaração (horário de Brasília) */
  declaradoEm: Date;
  inicioViagem: string;
  fimViagem: string;
  veiculos: VeiculoCiot[];
  origem: { codigoMunicipio?: string | null; cep?: string | null };
  destino: { codigoMunicipio?: string | null; cep?: string | null };
  distanciaKm: number;
  carga: { natureza: string; pesoKg: number; tipo: string };
  pagamento: {
    tipo: string;
    banco?: string | null;
    agencia?: string | null;
    conta?: string | null;
    chavePix?: string | null;
    /** Quem recebe: a transportadora */
    creditado: string;
    parcelas?: { numero: number; vencimento: string; valor: number }[];
  };
  altoDesempenho: boolean;
  retornoVazio: boolean;
}

const so = (t: string | null | undefined) => (t ?? "").replace(/\D/g, "");
const doc = (t: string) => t.toUpperCase().replace(/[^0-9A-Z]/g, "");
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** RNTRC com 9 números (o de 8 ganha um zero à esquerda: regra B60). */
export function rntrc9(t: string): string {
  const d = so(t);
  if (d.length === 8) return `0${d}`;
  if (d.length === 9) return d;
  throw new Error("RNTRC inválido: informe os 8 ou 9 números do registro na ANTT.");
}

/** Data e hora no horário de Brasília, no formato da ANTT (yyyy-MM-ddTHH:mm:ss). */
export function dataHoraBrasilia(d: Date): string {
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "medium" }).format(d);
  return p.replace(" ", "T");
}

/**
 * Mensagem do serviço DeclaracaoOperacaoTransporte para carga lotação
 * (TipoOperacao = 1) feita com a frota própria. Confere antes o que a ANTT
 * recusaria, com a mensagem em português claro.
 */
export function montarDeclaracaoCiot(e: EntradaCiot): Record<string, unknown> {
  if (!/^\d{12}$/.test(e.idOperacao)) throw new Error("Identificador da operação inválido.");
  const contratado = doc(e.contratado.documento);
  const contratante = doc(e.contratante.documento);
  const destinatario = doc(e.destinatario.documento);
  for (const [nome, d] of [["da transportadora", contratado], ["de quem paga o frete", contratante], ["do destinatário", destinatario]] as const) {
    if (!/^(\d{11}|[0-9A-Z]{12}\d{2})$/.test(d)) throw new Error(`CPF ou CNPJ ${nome} inválido.`);
  }
  if (!(e.valorFrete > 0)) throw new Error("Informe o valor do frete.");
  if (!DATA.test(e.inicioViagem) || !DATA.test(e.fimViagem)) throw new Error("Informe as datas de início e de fim da viagem.");
  const hoje = dataHoraBrasilia(e.declaradoEm).slice(0, 10);
  if (e.inicioViagem < hoje) throw new Error("A viagem não pode começar antes de hoje.");
  if (e.fimViagem < e.inicioViagem) throw new Error("O fim da viagem não pode ser antes do início.");
  const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
  if (dias(hoje, e.inicioViagem) > 30) throw new Error("A viagem precisa começar em até 30 dias.");
  if (dias(e.inicioViagem, e.fimViagem) > 90) throw new Error("A viagem pode durar no máximo 90 dias.");

  if (!e.veiculos.length || e.veiculos.length > 5) throw new Error("Informe de 1 a 5 veículos (caminhão e carretas).");
  const placas = e.veiculos.map((v) => v.placa.toUpperCase().replace(/[^0-9A-Z]/g, ""));
  if (placas.some((p) => !/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p))) throw new Error("Placa inválida.");
  if (new Set(placas).size !== placas.length) throw new Error("Placa repetida.");
  const automotores = e.veiculos.filter((v) => v.automotor);
  if (automotores.length !== 1) throw new Error("Informe um caminhão (e só um) na operação.");
  if (automotores[0].cavalo && e.veiculos.length < 2) throw new Error("Cavalo-trator precisa de ao menos uma carreta.");
  for (const v of e.veiculos) {
    const min = v.automotor ? 2 : 1;
    if (!Number.isInteger(v.eixos) || v.eixos < min || v.eixos > 4) {
      throw new Error(`Número de eixos de ${v.placa} inválido: ${v.automotor ? "caminhão de 2 a 4" : "carreta de 1 a 4"}.`);
    }
  }

  const local = (l: EntradaCiot["origem"], sufixo: "Origem" | "Destino") => {
    const cep = so(l.cep);
    const mun = so(l.codigoMunicipio);
    // Sempre o mais específico: CEP antes do município
    if (/^\d{8}$/.test(cep)) return { tipo: "cep", valor: cep, obj: { [`Cep${sufixo}`]: cep } };
    if (/^\d{7}$/.test(mun)) return { tipo: "municipio", valor: mun, obj: { [`CodigoMunicipio${sufixo}`]: Number(mun) } };
    throw new Error(`Informe o município ou o CEP de ${sufixo === "Origem" ? "origem" : "destino"}.`);
  };
  let origem = local(e.origem, "Origem");
  let destino = local(e.destino, "Destino");
  if (origem.tipo !== destino.tipo) {
    // Origem e destino precisam usar a mesma forma (regra B111): cai para o município
    origem = local({ codigoMunicipio: e.origem.codigoMunicipio }, "Origem");
    destino = local({ codigoMunicipio: e.destino.codigoMunicipio }, "Destino");
  }
  if (origem.valor === destino.valor) {
    throw new Error(origem.tipo === "cep" ? "Origem e destino com o mesmo CEP: a ANTT não aceita." : "Origem e destino no mesmo município: informe os CEPs de carregamento e de descarga.");
  }
  if (!Number.isInteger(e.distanciaKm) || e.distanciaKm <= 0 || e.distanciaKm > 99_999_999) throw new Error("Informe a distância da viagem em km.");

  const natureza = so(e.carga.natureza);
  if (!/^\d{4}$/.test(natureza)) throw new Error("Informe a natureza da carga (os 4 primeiros números do NCM do produto).");
  if (!(e.carga.pesoKg > 0) || e.carga.pesoKg > 9_999_999.99) throw new Error("Informe o peso da carga em kg.");
  if (!TIPOS_CARGA_CIOT.some((t) => t.valor === e.carga.tipo)) throw new Error("Escolha o tipo de carga.");

  const p = e.pagamento;
  if (!TIPOS_PAGAMENTO_CIOT.some((t) => t.valor === p.tipo)) throw new Error("Escolha como o frete é pago.");
  const creditado = doc(p.creditado);
  if (!/^(\d{11}|[0-9A-Z]{12}\d{2})$/.test(creditado)) throw new Error("CPF ou CNPJ de quem recebe o frete inválido.");
  const pag: Record<string, unknown> = { TipoPagamento: Number(p.tipo) };
  if (["2", "3", "4"].includes(p.tipo)) {
    if (!/^\d{1,3}$/.test(so(p.banco)) || !so(p.agencia) || !(p.conta ?? "").trim()) throw new Error("Informe o banco, a agência e a conta que recebe o frete.");
    pag.CodigoInstituicaoFinanceira = Number(so(p.banco));
    pag.NumeroAgencia = so(p.agencia).slice(0, 10);
    pag.NumeroConta = (p.conta ?? "").replace(/[^0-9A-Za-z-]/g, "").slice(0, 20);
  } else if (p.tipo === "6") {
    const chave = (p.chavePix ?? "").trim();
    if (!chave || chave.length > 77) throw new Error("Informe a chave Pix que recebe o frete.");
    pag.ChavePix = chave;
  }
  pag.CpfCnpjCreditado = creditado;
  const parcelas = p.parcelas ?? [];
  if (parcelas.length) {
    if (parcelas.some((x) => !DATA.test(x.vencimento) || !(x.valor > 0))) throw new Error("Parcela do frete com vencimento ou valor inválido.");
    // A prazo: uma linha de pagamento por parcela
    return corpo(parcelas.map((x) => ({ ...pag, IndPagamento: 1, NumeroParcela: x.numero, DataVencimento: x.vencimento, ValorParcela: Number(x.valor.toFixed(2)) })));
  }
  return corpo([{ ...pag, IndPagamento: 0 }]);

  function corpo(infPagamento: Record<string, unknown>[]) {
    return {
      IdOperacaoTransporte: e.idOperacao,
      TipoOperacao: 1,
      CpfCnpjContratado: contratado,
      RNTRCContratado: rntrc9(e.contratado.rntrc),
      CpfCnpjContratante: contratante,
      CpfCnpjDestinatario: destinatario,
      ValorFrete: Number(e.valorFrete.toFixed(2)),
      DataDeclaracao: dataHoraBrasilia(e.declaradoEm),
      IndContingencia: false,
      DataInicioViagem: e.inicioViagem,
      DataFimViagem: e.fimViagem,
      Veiculos: e.veiculos.map((v, i) => ({ Placa: placas[i], NumeroEixos: String(v.eixos) })),
      OrigemDestino: [{ Origem: origem.obj, Destino: destino.obj, DistanciaPercorrida: e.distanciaKm }],
      DadosCarga: { CodigoNaturezaCarga: Number(natureza), PesoCarga: Number(e.carga.pesoKg.toFixed(2)), CodigoTipoCarga: Number(e.carga.tipo) },
      InfPagamento: infPagamento,
      InfIndicadoresOperacionais: { IndAltoDesempenho: e.altoDesempenho, IndRetornoVazio: e.retornoVazio, ComposicaoVeicular: e.veiculos.length > 1 },
    };
  }
}

export interface RetornoAntt {
  ok: boolean;
  codigos: string[];
  mensagens: string[];
  protocolo: string | null;
  dados: Record<string, unknown>;
}

/** Lê a resposta da ANTT: 110/111 é sucesso; o resto é rejeição, com o texto dela. */
export function lerRetornoAntt(corpo: string): RetornoAntt {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(corpo) as Record<string, unknown>;
  } catch {
    return { ok: false, codigos: [], mensagens: ["A ANTT devolveu uma resposta que não deu para ler."], protocolo: null, dados: {} };
  }
  const campo = (nome: string) => {
    const k = Object.keys(j).find((x) => x.toLowerCase() === nome);
    return k ? j[k] : undefined;
  };
  const lista = (v: unknown) => (Array.isArray(v) ? v.map(String) : v == null || v === "" ? [] : [String(v)]);
  const codigos = lista(campo("codigo"));
  const mensagens = lista(campo("mensagem"));
  return {
    ok: codigos.length > 0 && codigos.every((c) => c === "110" || c === "111"),
    codigos,
    mensagens,
    protocolo: campo("protocolo") == null ? null : String(campo("protocolo")),
    dados: j,
  };
}

/** CIOT de 12 números (o que vai no MDF-e) a partir do código devolvido (12, ou 16 com o verificador). */
export function ciotDoMdfe(codigo: string): string {
  const d = so(codigo);
  if (d.length !== 12 && d.length !== 16) throw new Error("A ANTT devolveu um CIOT em formato inesperado.");
  return d.slice(0, 12);
}
