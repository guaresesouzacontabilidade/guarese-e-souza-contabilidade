/**
 * Indicador do processo completo da venda com OS:
 * início da venda (primeiro item no caixa) → venda finalizada (OS gerada) →
 * OS finalizada (entregue). Tudo em minutos corridos.
 */

export interface LinhaTempoVenda {
  os_id: string;
  os_numero: number;
  etapa: string;
  venda_numero: number;
  cliente: string;
  vendedor: string | null;
  entrega_forma: string;
  meta_minutos: number | null;
  iniciada_em: string | null;
  finalizada_em: string;
  entregue_em: string | null;
  valor_venda: number | string;
}

export interface TemposDaLinha {
  /** Do primeiro item no caixa até finalizar a venda (sem o início, não há). */
  atendimento: number | null;
  /** Da venda finalizada até a OS entregue. */
  entrega: number | null;
  /** Do início (ou da finalização, quando não há início) até a OS entregue. */
  completo: number | null;
  /** Entregue dentro da meta da forma de entrega (null sem meta ou sem entrega). */
  noPrazo: boolean | null;
}

export interface Estatistica {
  quantidade: number;
  media: number | null;
  maior: number | null;
}

export interface GrupoTempos {
  nome: string;
  vendas: number;
  entregues: number;
  entrega: Estatistica;
  completo: Estatistica;
  meta: number | null;
  noPrazo: number;
  comMeta: number;
}

export interface ResumoTempos {
  vendas: number;
  entregues: number;
  emAberto: number;
  atendimento: Estatistica;
  entrega: Estatistica;
  completo: Estatistica;
  noPrazo: number;
  comMeta: number;
  porForma: GrupoTempos[];
  porVendedor: GrupoTempos[];
}

export function minutosEntre(de: string | null | undefined, ate: string | null | undefined): number | null {
  if (!de || !ate) return null;
  const m = (new Date(ate).getTime() - new Date(de).getTime()) / 60000;
  return Number.isFinite(m) ? Math.max(0, Math.round(m * 10) / 10) : null;
}

export function temposDaLinha(l: LinhaTempoVenda): TemposDaLinha {
  const atendimento = minutosEntre(l.iniciada_em, l.finalizada_em);
  const entrega = l.etapa === "entregue" ? minutosEntre(l.finalizada_em, l.entregue_em) : null;
  const completo = l.etapa === "entregue" ? minutosEntre(l.iniciada_em ?? l.finalizada_em, l.entregue_em) : null;
  return { atendimento, entrega, completo, noPrazo: entrega !== null && l.meta_minutos ? entrega <= l.meta_minutos : null };
}

function estatistica(valores: (number | null)[]): Estatistica {
  const v = valores.filter((x): x is number => x !== null);
  if (!v.length) return { quantidade: 0, media: null, maior: null };
  return { quantidade: v.length, media: Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10, maior: Math.max(...v) };
}

function agrupar(linhas: LinhaTempoVenda[], chave: (l: LinhaTempoVenda) => string): GrupoTempos[] {
  const grupos = new Map<string, LinhaTempoVenda[]>();
  for (const l of linhas) {
    const k = chave(l);
    grupos.set(k, [...(grupos.get(k) ?? []), l]);
  }
  return [...grupos.entries()]
    .map(([nome, ls]) => {
      const t = ls.map(temposDaLinha);
      const metas = [...new Set(ls.map((l) => l.meta_minutos).filter((m): m is number => Boolean(m)))];
      return {
        nome,
        vendas: ls.length,
        entregues: ls.filter((l) => l.etapa === "entregue").length,
        entrega: estatistica(t.map((x) => x.entrega)),
        completo: estatistica(t.map((x) => x.completo)),
        meta: metas.length === 1 ? metas[0] : null,
        noPrazo: t.filter((x) => x.noPrazo === true).length,
        comMeta: t.filter((x) => x.noPrazo !== null).length,
      };
    })
    .sort((a, b) => b.vendas - a.vendas || a.nome.localeCompare(b.nome, "pt-BR"));
}

export function resumoTempos(linhas: LinhaTempoVenda[]): ResumoTempos {
  const t = linhas.map(temposDaLinha);
  return {
    vendas: linhas.length,
    entregues: linhas.filter((l) => l.etapa === "entregue").length,
    emAberto: linhas.filter((l) => l.etapa !== "entregue").length,
    atendimento: estatistica(t.map((x) => x.atendimento)),
    entrega: estatistica(t.map((x) => x.entrega)),
    completo: estatistica(t.map((x) => x.completo)),
    noPrazo: t.filter((x) => x.noPrazo === true).length,
    comMeta: t.filter((x) => x.noPrazo !== null).length,
    porForma: agrupar(linhas, (l) => l.entrega_forma || "Sem forma"),
    porVendedor: agrupar(linhas, (l) => l.vendedor || "Sem vendedor"),
  };
}

/** Duração em palavras curtas: "8 min", "1 h 05 min", "2 d 3 h". */
export function formatarDuracao(min: number | null | undefined): string {
  if (min === null || min === undefined || !Number.isFinite(min)) return "—";
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
  const d = Math.floor(m / 1440);
  const h = Math.round((m % 1440) / 60);
  return h ? `${d} d ${h} h` : `${d} d`;
}

/** "7 de 9 (78%)" — dentro da meta, sobre as entregues que têm meta. */
export function rotuloNoPrazo(noPrazo: number, comMeta: number): string {
  if (!comMeta) return "—";
  return `${noPrazo} de ${comMeta} (${Math.round((noPrazo / comMeta) * 100)}%)`;
}
