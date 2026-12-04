import { valorPorExtenso } from "@/lib/declaracoes/extenso";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarDocumento, nomeMes } from "@/lib/formatos";
import { formatarCnj, formatarOab, segmentoCnj, type EstadoCivil } from "./rotulos";

/**
 * Preenchimento dos modelos: os campos {{cliente.nome}}, {{processo.numero}}...
 * viram os dados do cliente, da parte contrária, do processo, do advogado e do
 * escritório. Dado que falta não é inventado: vira "[PREENCHER: ...]" para o
 * advogado completar (aparece destacado e é cobrado antes de marcar como final).
 */

export type Genero = "M" | "F" | null;

interface Endereco {
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
}

export interface PessoaDoc extends Endereco {
  tipo_pessoa: "PF" | "PJ";
  nome: string;
  documento: string | null;
  genero: Genero;
  nacionalidade: string | null;
  estado_civil: EstadoCivil | null;
  profissao: string | null;
  rg?: string | null;
  rg_orgao?: string | null;
  email?: string | null;
  telefone?: string | null;
  representante_nome?: string | null;
  representante_cpf?: string | null;
  representante_cargo?: string | null;
}

export interface ProcessoDoc {
  numero: string | null;
  titulo: string;
  area: string;
  classe: string | null;
  assunto: string | null;
  orgao: string | null;
  comarca: string | null;
  uf: string | null;
  tribunal: string | null;
  valor_causa: number | string | null;
}

export interface AdvogadoDoc {
  nome: string;
  genero: Genero;
  categoria: string;
  oab_numero: string | null;
  oab_uf: string | null;
  email: string | null;
  telefone: string | null;
}

export interface EscritorioDoc {
  nome: string;
  documento: string | null;
  registro_oab: string | null;
  endereco: string | null;
  cidade: string;
  telefone: string | null;
  email: string | null;
}

export interface DadosPreenchimento {
  cliente: PessoaDoc | null;
  /** Parte contrária principal do processo. */
  parte: PessoaDoc | null;
  processo: ProcessoDoc | null;
  /** Quem faz o documento (assina como advogado). */
  advogado: AdvogadoDoc | null;
  /** Advogados do processo (responsável e equipe) ou, sem processo, quem faz o documento. */
  equipe: AdvogadoDoc[];
  escritorio: EscritorioDoc;
  /** Data do documento (AAAA-MM-DD). */
  hoje: string;
}

/** Campos que o editor oferece para inserir no texto. */
export const CAMPOS: { chave: string; rotulo: string; grupo: string }[] = [
  { chave: "cliente.nome", rotulo: "Nome do cliente", grupo: "Cliente" },
  { chave: "cliente.qualificacao", rotulo: "Qualificação completa do cliente", grupo: "Cliente" },
  { chave: "cliente.documento", rotulo: "CPF/CNPJ do cliente", grupo: "Cliente" },
  { chave: "cliente.endereco", rotulo: "Endereço do cliente", grupo: "Cliente" },
  { chave: "cliente.email", rotulo: "E-mail do cliente", grupo: "Cliente" },
  { chave: "cliente.telefone", rotulo: "Telefone do cliente", grupo: "Cliente" },
  { chave: "parte.nome", rotulo: "Nome da parte contrária", grupo: "Parte contrária" },
  { chave: "parte.qualificacao", rotulo: "Qualificação da parte contrária", grupo: "Parte contrária" },
  { chave: "parte.documento", rotulo: "CPF/CNPJ da parte contrária", grupo: "Parte contrária" },
  { chave: "parte.endereco", rotulo: "Endereço da parte contrária", grupo: "Parte contrária" },
  { chave: "processo.enderecamento", rotulo: "Endereçamento ao juízo", grupo: "Processo" },
  { chave: "processo.numero", rotulo: "Número do processo", grupo: "Processo" },
  { chave: "processo.titulo", rotulo: "Título do processo", grupo: "Processo" },
  { chave: "processo.classe", rotulo: "Classe (tipo de ação)", grupo: "Processo" },
  { chave: "processo.orgao", rotulo: "Vara / juízo", grupo: "Processo" },
  { chave: "processo.comarca", rotulo: "Comarca", grupo: "Processo" },
  { chave: "processo.valor_causa", rotulo: "Valor da causa (com extenso)", grupo: "Processo" },
  { chave: "advogado.nome", rotulo: "Nome de quem assina", grupo: "Advogado" },
  { chave: "advogado.oab", rotulo: "OAB de quem assina", grupo: "Advogado" },
  { chave: "advogados.qualificacao", rotulo: "Advogados do processo (qualificação)", grupo: "Advogado" },
  { chave: "assinatura", rotulo: "Local, data e assinatura do advogado", grupo: "Advogado" },
  { chave: "assinatura_cliente", rotulo: "Local, data e assinatura do cliente", grupo: "Cliente" },
  { chave: "escritorio.nome", rotulo: "Nome do escritório", grupo: "Escritório" },
  { chave: "escritorio.endereco", rotulo: "Endereço do escritório", grupo: "Escritório" },
  { chave: "data.extenso", rotulo: "Data por extenso", grupo: "Data" },
  { chave: "local_data", rotulo: "Cidade e data por extenso", grupo: "Data" },
];

const ROTULO_CAMPO = new Map(CAMPOS.map((c) => [c.chave, c.rotulo]));

/** "[PREENCHER: CPF do cliente]" — dado que falta, para o advogado completar. */
export function faltando(rotulo: string) {
  return `[PREENCHER: ${rotulo}]`;
}

/** Terminação conforme o gênero: "o", "a" ou "o(a)" quando não informado. */
function g(genero: Genero, masc = "o", fem = "a") {
  return genero === "M" ? masc : genero === "F" ? fem : `${masc}(${fem})`;
}

const CIVIL: Record<EstadoCivil, [string, string]> = {
  solteiro: ["solteiro", "solteira"],
  casado: ["casado", "casada"],
  divorciado: ["divorciado", "divorciada"],
  viuvo: ["viúvo", "viúva"],
  separado: ["separado judicialmente", "separada judicialmente"],
  uniao_estavel: ["em união estável", "em união estável"],
};

function estadoCivil(e: EstadoCivil | null, genero: Genero): string | null {
  if (!e) return null;
  const [m, f] = CIVIL[e];
  if (genero === "M") return m;
  if (genero === "F") return f;
  return m === f ? m : `${m}(a)`;
}

/** Endereço numa frase: "Rua X, nº 10, Sala 2, Centro, Palmas/TO, CEP 77000-000". */
export function enderecoFrase(e: Partial<Endereco> | null | undefined): string | null {
  if (!e || !e.logradouro) return null;
  const cep = e.cep && /^\d{8}$/.test(e.cep) ? `CEP ${e.cep.slice(0, 5)}-${e.cep.slice(5)}` : null;
  return [e.logradouro, e.numero ? `nº ${e.numero}` : "s/nº", e.complemento, e.bairro, [e.cidade, e.uf].filter(Boolean).join("/") || null, cep]
    .filter(Boolean)
    .join(", ");
}

/** Qualificação completa da pessoa, como nas peças. */
export function qualificacao(p: PessoaDoc | null, quem: "do cliente" | "da parte contrária"): string {
  if (!p) return faltando(`qualificação ${quem}`);
  const nome = p.nome.toLocaleUpperCase("pt-BR");
  const endereco = enderecoFrase(p);
  if (p.tipo_pessoa === "PJ") {
    const partes = [
      nome,
      "pessoa jurídica de direito privado",
      `inscrita no CNPJ sob o nº ${p.documento ? formatarDocumento(p.documento) : faltando(`CNPJ ${quem}`)}`,
      `com sede na ${endereco ?? faltando(`endereço ${quem}`)}`,
    ];
    if (p.email) partes.push(`endereço eletrônico ${p.email}`);
    if (p.representante_nome) {
      partes.push(
        `neste ato representada por ${p.representante_nome}${p.representante_cargo ? `, ${p.representante_cargo}` : ""}${
          p.representante_cpf ? `, inscrito(a) no CPF sob o nº ${formatarDocumento(p.representante_cpf)}` : ""
        }`,
      );
    }
    return partes.join(", ");
  }
  const x = p.genero;
  const partes = [
    nome,
    p.nacionalidade?.toLocaleLowerCase("pt-BR") ?? faltando(`nacionalidade ${quem}`),
    estadoCivil(p.estado_civil, x) ?? faltando(`estado civil ${quem}`),
    p.profissao?.toLocaleLowerCase("pt-BR") ?? faltando(`profissão ${quem}`),
  ];
  if (p.rg) partes.push(`portador${x === "M" ? "" : x === "F" ? "a" : "(a)"} da cédula de identidade RG nº ${p.rg}${p.rg_orgao ? ` ${p.rg_orgao}` : ""}`);
  partes.push(`inscrit${g(x)} no CPF sob o nº ${p.documento ? formatarDocumento(p.documento) : faltando(`CPF ${quem}`)}`);
  if (p.email) partes.push(`endereço eletrônico ${p.email}`);
  partes.push(`residente e domiciliad${g(x)} na ${endereco ?? faltando(`endereço ${quem}`)}`);
  return partes.join(", ");
}

function profissaoAdvogado(a: AdvogadoDoc) {
  if (a.categoria === "estagiario") return `estagiári${g(a.genero)} de Direito`;
  return `advogad${g(a.genero)}`;
}

/** "FULANA, advogada inscrita na OAB/TO nº 1.234". */
function advogadoCurto(a: AdvogadoDoc): string {
  const oab = formatarOab(a.oab_numero, a.oab_uf);
  return `${a.nome.toLocaleUpperCase("pt-BR")}, ${profissaoAdvogado(a)}${oab ? ` inscrit${g(a.genero)} na ${oab}` : ""}`;
}

/** Advogados do processo, com o endereço profissional onde recebem as intimações. */
function advogadosQualificacao(lista: AdvogadoDoc[], escritorio: EscritorioDoc): string {
  if (!lista.length) return faltando("advogados do processo");
  const nomes = lista.map(advogadoCurto);
  const juntos = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join("; ")} e ${nomes[nomes.length - 1]}`;
  const plural = lista.length > 1;
  const end = escritorio.endereco ?? faltando("endereço do escritório");
  return `${juntos}, com escritório profissional na ${end}${escritorio.email ? `, endereço eletrônico ${escritorio.email}` : ""}, onde ${plural ? "recebem" : "recebe"} as intimações`;
}

/** Endereçamento ao juízo conforme a Justiça (estadual, federal ou do trabalho). */
function enderecamento(p: ProcessoDoc | null): string {
  if (!p) return faltando("endereçamento ao juízo");
  const orgao = (p.orgao ?? faltando("vara / juízo")).toLocaleUpperCase("pt-BR");
  const local = p.comarca ? `${p.comarca}${p.uf ? `/${p.uf}` : ""}`.toLocaleUpperCase("pt-BR") : faltando("comarca");
  // A vara já diz o lugar ("1ª Vara do Trabalho de Palmas", "2ª Vara Cível da Comarca de Palmas"): não repete
  const sem = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const jaDizOLugar = Boolean(p.orgao && p.comarca && sem(p.orgao).includes(sem(p.comarca)));
  const comLugar = (ligacao: string) => (jaDizOLugar ? `${orgao}${p.uf && !sem(p.orgao!).includes(`/${sem(p.uf)}`) ? `/${p.uf}` : ""}` : `${orgao} ${ligacao} ${local}`);
  const segmento = segmentoCnj(p.numero);
  const tribunal = (p.tribunal ?? "").toUpperCase();
  if (p.area === "trabalhista" || segmento === "Justiça do Trabalho" || tribunal.startsWith("TRT")) {
    return `EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) DA ${comLugar("DE")}`;
  }
  if (segmento === "Justiça Federal" || tribunal.startsWith("TRF")) {
    return `EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) FEDERAL DA ${comLugar("DA SEÇÃO JUDICIÁRIA DE")}`;
  }
  return `EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA ${comLugar("DA COMARCA DE")}`;
}

/** "4 de dezembro de 2026". */
export function dataExtenso(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number);
  return `${d} de ${nomeMes(m)} de ${a}`;
}

function valorCausa(v: number | string | null | undefined): string | null {
  if (v === null || v === undefined || v === "") return null;
  return `${formatarMoeda(v)} (${valorPorExtenso(v)})`;
}

function assinatura(local: string, nome: string, extra: string | null): string {
  return [">> " + local, ">> ", ">> ", ">> _______________________________________", `>> **${nome}**`, extra ? `>> ${extra}` : null]
    .filter((l): l is string => l !== null)
    .join("\n");
}

/** Valores de cada campo (null: dado que falta). */
export function valoresCampos(d: DadosPreenchimento): Record<string, string | null> {
  const c = d.cliente;
  const p = d.parte;
  const pr = d.processo;
  const a = d.advogado;
  const local = `${d.escritorio.cidade || faltando("cidade do escritório")}, ${dataExtenso(d.hoje)}`;
  return {
    "cliente.nome": c?.nome.toLocaleUpperCase("pt-BR") ?? null,
    "cliente.qualificacao": qualificacao(c, "do cliente"),
    "cliente.documento": c?.documento ? formatarDocumento(c.documento) : null,
    "cliente.endereco": enderecoFrase(c),
    "cliente.email": c?.email ?? null,
    "cliente.telefone": c?.telefone ?? null,
    "parte.nome": p?.nome.toLocaleUpperCase("pt-BR") ?? null,
    "parte.qualificacao": p ? qualificacao(p, "da parte contrária") : null,
    "parte.documento": p?.documento ? formatarDocumento(p.documento) : null,
    "parte.endereco": enderecoFrase(p),
    "processo.enderecamento": enderecamento(pr),
    "processo.numero": pr?.numero ? formatarCnj(pr.numero) : null,
    "processo.titulo": pr?.titulo ?? null,
    "processo.classe": pr?.classe ?? null,
    "processo.orgao": pr?.orgao ?? null,
    "processo.comarca": pr?.comarca ? `${pr.comarca}${pr.uf ? `/${pr.uf}` : ""}` : null,
    "processo.valor_causa": valorCausa(pr?.valor_causa),
    "advogado.nome": a?.nome.toLocaleUpperCase("pt-BR") ?? null,
    "advogado.oab": a ? formatarOab(a.oab_numero, a.oab_uf) || null : null,
    "advogados.qualificacao": advogadosQualificacao(d.equipe, d.escritorio),
    assinatura: assinatura(local, a?.nome.toLocaleUpperCase("pt-BR") ?? faltando("advogado"), a ? formatarOab(a.oab_numero, a.oab_uf) || null : null),
    assinatura_cliente: assinatura(
      local,
      c?.nome.toLocaleUpperCase("pt-BR") ?? faltando("cliente"),
      c?.documento ? `${c.tipo_pessoa === "PJ" ? "CNPJ" : "CPF"} ${formatarDocumento(c.documento)}` : null,
    ),
    "escritorio.nome": d.escritorio.nome,
    "escritorio.endereco": d.escritorio.endereco,
    "data.extenso": dataExtenso(d.hoje),
    local_data: local,
  };
}

/** Troca os campos {{...}} do texto pelos dados (o que falta vira "[PREENCHER: ...]"). */
export function preencher(texto: string, d: DadosPreenchimento): string {
  const valores = valoresCampos(d);
  return texto.replace(/\{\{\s*([a-z_]+(?:\.[a-z_]+)?)\s*\}\}/g, (_tudo, chave: string) => {
    if (!(chave in valores)) return faltando(chave);
    return valores[chave] ?? faltando(ROTULO_CAMPO.get(chave) ?? chave);
  });
}

/** O texto ainda tem campos {{...}} por preencher? */
export function temCampos(texto: string): boolean {
  return /\{\{\s*[a-z_]+(?:\.[a-z_]+)?\s*\}\}/.test(texto);
}
