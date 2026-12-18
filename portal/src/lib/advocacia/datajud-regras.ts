import { z } from "zod";

/**
 * Regras da consulta ao DataJud (API Pública do CNJ), sem rede: o tribunal
 * pelo número do processo, a leitura da resposta (capa e movimentações) e a
 * forma como cada movimentação vira um andamento. A API não traz as partes,
 * as peças nem os processos em segredo de justiça.
 */

export const DATAJUD_URL = "https://api-publica.datajud.cnj.jus.br";

/** UF de cada código de tribunal (TR) na Justiça Estadual e na Eleitoral. */
const UF_POR_TR = ["ac", "al", "ap", "am", "ba", "ce", "df", "es", "go", "ma", "mt", "ms", "mg", "pa", "pb", "pr", "pe", "pi", "rj", "rn", "rs", "ro", "rr", "sc", "se", "sp", "to"];

/** Nome do tribunal na API ("tjto", "trt10", "trf1", "tre-to"...) pelo número CNJ (J e TR), ou null se não estiver no DataJud. */
export function tribunalDataJud(numero: string | null | undefined): string | null {
  const d = (numero ?? "").replace(/\D/g, "");
  if (d.length !== 20) return null;
  const j = Number(d[13]);
  const tr = Number(d.slice(14, 16));
  const uf = tr >= 1 && tr <= 27 ? UF_POR_TR[tr - 1] : null;
  switch (j) {
    case 3:
      return "stj";
    case 4:
      return tr >= 1 && tr <= 6 ? `trf${tr}` : null;
    case 5:
      return tr === 0 ? "tst" : tr <= 24 ? `trt${tr}` : null;
    case 6:
      return tr === 0 ? "tse" : uf ? `tre-${uf}` : null;
    case 7:
      return "stm";
    case 8:
      return uf ? (uf === "df" ? "tjdft" : `tj${uf}`) : null;
    case 9:
      return ({ 13: "tjmmg", 21: "tjmrs", 26: "tjmsp" } as Record<number, string>)[tr] ?? null;
    default:
      // 1 (STF) e 2 (CNJ) não estão na API pública
      return null;
  }
}

export function enderecoDataJud(tribunal: string) {
  return `${DATAJUD_URL}/api_publica_${tribunal}/_search`;
}

// ---------------------------------------------------------------- resposta

const nome = z.object({ nome: z.string().optional() }).passthrough();
const movimentoSchema = z
  .object({
    codigo: z.number().optional(),
    nome: z.string().optional(),
    dataHora: z.string().optional(),
    complementosTabelados: z.array(z.object({ nome: z.string().optional(), descricao: z.string().optional() }).passthrough()).optional(),
  })
  .passthrough();
const fonteSchema = z
  .object({
    numeroProcesso: z.string().optional(),
    tribunal: z.string().optional(),
    grau: z.string().optional(),
    dataAjuizamento: z.string().optional(),
    dataHoraUltimaAtualizacao: z.string().optional(),
    nivelSigilo: z.number().optional(),
    classe: nome.optional(),
    orgaoJulgador: nome.optional(),
    sistema: nome.optional(),
    formato: nome.optional(),
    // Alguns tribunais mandam a lista de assuntos aninhada
    assuntos: z.array(z.union([nome, z.array(nome)])).optional(),
    movimentos: z.array(movimentoSchema).optional(),
  })
  .passthrough();
const respostaSchema = z.object({ hits: z.object({ hits: z.array(z.object({ _source: fonteSchema }).passthrough()) }).passthrough() }).passthrough();

export type TipoAndamento = "andamento" | "despacho" | "decisao" | "sentenca" | "audiencia" | "publicacao" | "protocolo";

export interface CapaTribunal {
  tribunal: string | null;
  graus: string[];
  classe: string | null;
  orgao: string | null;
  assuntos: string | null;
  /** Data de ajuizamento (AAAA-MM-DD). */
  ajuizamento: string | null;
  /** Última atualização dos dados no DataJud (ISO). */
  atualizado_em: string | null;
  sistema: string | null;
}

export interface MovimentoTribunal {
  /** Identifica a movimentação (não entra de novo na próxima consulta). */
  chave: string;
  /** Dia da movimentação no fuso do escritório (AAAA-MM-DD). */
  data: string;
  tipo: TipoAndamento;
  descricao: string;
  codigo: number | null;
}

export type ResultadoConsulta =
  | { situacao: "ok"; capa: CapaTribunal; movimentos: MovimentoTribunal[] }
  | { situacao: "nao_encontrado" }
  | { situacao: "erro"; erro: string };

const GRAUS: Record<string, string> = { G1: "1º grau", G2: "2º grau", JE: "Juizado Especial", TR: "Turma Recursal", SUP: "Tribunal superior" };

function semAcento(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Tipo de andamento pela descrição da movimentação (Tabela Processual Unificada do CNJ). */
export function tipoDoMovimento(nomeMovimento: string): TipoAndamento {
  const t = semAcento(nomeMovimento);
  if (/julgament|sentenc|procedencia|extincao|homologac/.test(t)) return "sentenca";
  if (/decis|liminar|tutela|antecipac/.test(t)) return "decisao";
  if (/despacho|mero expediente/.test(t)) return "despacho";
  if (/audiencia/.test(t)) return "audiencia";
  if (/publicac|intimac|disponibiliza|citac|notificac/.test(t)) return "publicacao";
  if (/juntada|peticao|protocolo/.test(t)) return "protocolo";
  return "andamento";
}

/** Dia (AAAA-MM-DD) no fuso do escritório; aceita ISO ou "AAAAMMDDhhmmss". */
export function diaDoTribunal(valor: string | undefined | null): string | null {
  if (!valor) return null;
  const compacto = /^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?$/.exec(valor);
  if (compacto) return `${compacto[1]}-${compacto[2]}-${compacto[3]}`;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Araguaina" }).format(d);
}

function resumo(texto: string) {
  let h = 5381;
  for (let i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Lê a resposta da API: só os registros do próprio número; capa do registro mais atualizado e as movimentações de todos os graus. */
export function lerRespostaDataJud(json: unknown, numero: string): ResultadoConsulta {
  const r = respostaSchema.safeParse(json);
  if (!r.success) return { situacao: "erro", erro: "Resposta do DataJud em formato inesperado." };
  const alvo = numero.replace(/\D/g, "");
  const fontes = r.data.hits.hits.map((h) => h._source).filter((f) => (f.numeroProcesso ?? "").replace(/\D/g, "") === alvo);
  if (!fontes.length) return { situacao: "nao_encontrado" };
  const graus = [...new Set(fontes.map((f) => f.grau).filter((g): g is string => Boolean(g)))];
  const atual = [...fontes].sort((a, b) => (b.dataHoraUltimaAtualizacao ?? "").localeCompare(a.dataHoraUltimaAtualizacao ?? ""))[0];
  const assuntos = [...new Set(fontes.flatMap((f) => (f.assuntos ?? []).flat().map((a) => a.nome?.trim()).filter((a): a is string => Boolean(a))))];
  const capa: CapaTribunal = {
    tribunal: atual.tribunal ?? null,
    graus,
    classe: atual.classe?.nome?.trim() || null,
    orgao: atual.orgaoJulgador?.nome?.trim() || null,
    assuntos: assuntos.length ? assuntos.join("; ").slice(0, 200) : null,
    ajuizamento: diaDoTribunal(atual.dataAjuizamento),
    atualizado_em: atual.dataHoraUltimaAtualizacao ?? null,
    sistema: atual.sistema?.nome ?? null,
  };
  const vistos = new Set<string>();
  const movimentos: MovimentoTribunal[] = [];
  for (const f of fontes) {
    const prefixo = graus.length > 1 && f.grau ? `[${GRAUS[f.grau] ?? f.grau}] ` : "";
    for (const m of f.movimentos ?? []) {
      const data = diaDoTribunal(m.dataHora);
      const nomeMov = m.nome?.trim();
      if (!data || !nomeMov) continue;
      const complementos = (m.complementosTabelados ?? [])
        .map((c) => c.nome?.trim())
        .filter((c): c is string => Boolean(c))
        .join("; ");
      const descricao = `${prefixo}${nomeMov}${complementos ? ` — ${complementos}` : ""}`.slice(0, 4000);
      const chave = `${f.grau ?? "?"}|${m.codigo ?? 0}|${m.dataHora}|${resumo(descricao)}`.slice(0, 300);
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      movimentos.push({ chave, data, tipo: tipoDoMovimento(nomeMov), descricao, codigo: typeof m.codigo === "number" ? m.codigo : null });
    }
  }
  movimentos.sort((a, b) => a.data.localeCompare(b.data));
  return { situacao: "ok", capa, movimentos };
}
