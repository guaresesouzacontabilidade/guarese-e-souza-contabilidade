import "server-only";
import type { ContextoEmpresa } from "@/lib/auth/sessao";
import { somarDias } from "@/lib/competencia";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarCompetencia, formatarData, formatarDocumento } from "@/lib/formatos";
import { SITUACAO_NFE } from "@/lib/nfe-emissao/rotulos";
import { SITUACAO_NFSE } from "@/lib/nfse-emissao/rotulos";
import { SITUACAO_CTE } from "@/lib/cte-emissao/rotulos";
import { SITUACAO_MDFE } from "@/lib/mdfe-emissao/rotulos";
import { buscarTudo } from "@/lib/supabase/paginar";
import { col, type Celula, type SecaoRelatorio } from "./secoes";

/**
 * Relatório das notas emitidas pelo portal (NFS-e, NF-e, NFC-e, CT-e e
 * MDF-e) no período: totais por tipo e por mês, por cliente e a lista com a
 * situação de cada uma. Só as de produção (as de teste ficam de fora). Cada
 * pessoa vê só os tipos de nota que o acesso dela permite.
 */

type Cliente = ContextoEmpresa["supabase"];

export type TipoNota = "nfse" | "nfe" | "nfce" | "cte" | "mdfe";
export const TIPOS_NOTA: Record<TipoNota, string> = { nfse: "NFS-e", nfe: "NF-e", nfce: "NFC-e", cte: "CT-e", mdfe: "MDF-e" };
export const ORDEM_TIPOS_NOTA: TipoNota[] = ["nfse", "nfe", "nfce", "cte", "mdfe"];

export type TipoRelatorioNotas = "notas" | "clientes";
export const RELATORIOS_NOTAS: Record<TipoRelatorioNotas, { titulo: string; descricao: string }> = {
  notas: {
    titulo: "Notas emitidas",
    descricao: "Totais por tipo e por mês e a lista de cada nota: número, cliente, valor e situação (emitida, cancelada, rejeitada...).",
  },
  clientes: {
    titulo: "Notas por cliente",
    descricao: "Quanto foi faturado para cada cliente (tomador ou destinatário) no período, com a quantidade de notas de cada tipo.",
  },
};
export const ORDEM_RELATORIOS_NOTAS: TipoRelatorioNotas[] = ["notas", "clientes"];

export interface ParametrosNotas {
  tipo: TipoRelatorioNotas;
  nota: TipoNota | null;
  inicio: string;
  fim: string;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function lerParametrosNotas(sp: Record<string, string | undefined>, hoje: string): ParametrosNotas | { erro: string } {
  const tipo = sp.relatorio as TipoRelatorioNotas;
  if (!RELATORIOS_NOTAS[tipo]) return { erro: "Escolha o relatório." };
  const nota = sp.nota && sp.nota in TIPOS_NOTA ? (sp.nota as TipoNota) : null;
  const fim = sp.fim && DATA.test(sp.fim) ? sp.fim : hoje;
  const inicio = sp.inicio && DATA.test(sp.inicio) ? sp.inicio : `${fim.slice(0, 7)}-01`;
  if (inicio > fim) return { erro: "A data inicial é depois da final." };
  if (somarDias(inicio, 366) < fim) return { erro: "Escolha um período de até 1 ano." };
  return { tipo, nota, inicio, fim };
}

interface Nota {
  tipo: TipoNota;
  data: string;
  numero: string;
  cliente: string;
  documento: string;
  valor: number;
  situacao: string;
  valida: boolean;
  cancelada: boolean;
  chave: string;
  detalhe: string;
}

// Emitida (vale) × cancelada × não emitida (rejeitada, sem resposta, na fila)
const VALIDAS = new Set(["autorizada", "cancelando", "encerrando", "encerrada"]);
const dataLocal = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
const num = (v: unknown) => dec((v as string | number | null) ?? 0).toNumber();
const doc = (d: string | null | undefined) => (d ? formatarDocumento(d) : "");
const intervalo = (p: ParametrosNotas) => ({ de: `${p.inicio}T00:00:00-03:00`, ate: `${somarDias(p.fim, 1)}T00:00:00-03:00` });

async function carregarNotas(supabase: Cliente, empresaId: string, p: ParametrosNotas, tipos: Set<TipoNota>): Promise<Nota[]> {
  const { de, ate } = intervalo(p);
  const quer = (t: TipoNota) => tipos.has(t) && (!p.nota || p.nota === t);
  const notas: Nota[] = [];
  const tarefas: Promise<void>[] = [];

  if (quer("nfe") || quer("nfce")) {
    tarefas.push(
      buscarTudo((a, b) =>
        supabase
          .from("nfe_emissoes")
          .select("modelo, serie, numero, situacao, destinatario_nome, destinatario_documento, valor_total, emitida_em, created_at, chave, natureza")
          .eq("empresa_id", empresaId)
          .eq("ambiente", "producao")
          .neq("situacao", "descartada")
          .gte("created_at", de)
          .lt("created_at", ate)
          .order("created_at")
          .range(a, b),
      ).then((l) => {
        for (const n of l) {
          const t: TipoNota = Number(n.modelo) === 65 ? "nfce" : "nfe";
          if (!quer(t)) continue;
          notas.push({
            tipo: t,
            data: dataLocal(n.emitida_em ?? n.created_at),
            numero: `${n.numero}/${n.serie}`,
            cliente: n.destinatario_nome || (t === "nfce" ? "Consumidor" : ""),
            documento: doc(n.destinatario_documento),
            valor: num(n.valor_total),
            situacao: SITUACAO_NFE[n.situacao as keyof typeof SITUACAO_NFE]?.rotulo ?? n.situacao,
            valida: VALIDAS.has(n.situacao),
            cancelada: n.situacao === "cancelada",
            chave: n.chave ?? "",
            detalhe: n.natureza ?? "",
          });
        }
      }),
    );
  }
  if (quer("nfse")) {
    tarefas.push(
      buscarTudo((a, b) =>
        supabase
          .from("nfse_emissoes")
          .select("serie, numero_dps, numero_nfse, situacao, tomador_nome, tomador_documento, valor, autorizada_em, created_at, chave_acesso, descricao")
          .eq("empresa_id", empresaId)
          .eq("ambiente", "producao")
          .gte("created_at", de)
          .lt("created_at", ate)
          .order("created_at")
          .range(a, b),
      ).then((l) => {
        for (const n of l) {
          notas.push({
            tipo: "nfse",
            data: dataLocal(n.autorizada_em ?? n.created_at),
            numero: n.numero_nfse ?? `DPS ${n.numero_dps}/${n.serie}`,
            cliente: n.tomador_nome ?? "Tomador não identificado",
            documento: doc(n.tomador_documento),
            valor: num(n.valor),
            situacao: SITUACAO_NFSE[n.situacao as keyof typeof SITUACAO_NFSE]?.rotulo ?? n.situacao,
            valida: VALIDAS.has(n.situacao),
            cancelada: n.situacao === "cancelada",
            chave: n.chave_acesso ?? "",
            detalhe: (n.descricao ?? "").slice(0, 120),
          });
        }
      }),
    );
  }
  if (quer("cte")) {
    tarefas.push(
      buscarTudo((a, b) =>
        supabase
          .from("cte_emissoes")
          .select("serie, numero, situacao, tomador_nome, tomador_documento, valor_total, emitida_em, created_at, chave, uf_inicio, uf_fim, municipio_inicio, municipio_fim")
          .eq("empresa_id", empresaId)
          .eq("ambiente", "producao")
          .neq("situacao", "descartada")
          .gte("created_at", de)
          .lt("created_at", ate)
          .order("created_at")
          .range(a, b),
      ).then((l) => {
        for (const n of l) {
          notas.push({
            tipo: "cte",
            data: dataLocal(n.emitida_em ?? n.created_at),
            numero: `${n.numero}/${n.serie}`,
            cliente: n.tomador_nome,
            documento: doc(n.tomador_documento),
            valor: num(n.valor_total),
            situacao: SITUACAO_CTE[n.situacao as keyof typeof SITUACAO_CTE]?.rotulo ?? n.situacao,
            valida: VALIDAS.has(n.situacao),
            cancelada: n.situacao === "cancelada",
            chave: n.chave ?? "",
            detalhe: `${n.municipio_inicio}/${n.uf_inicio} → ${n.municipio_fim}/${n.uf_fim}`,
          });
        }
      }),
    );
  }
  if (quer("mdfe")) {
    tarefas.push(
      buscarTudo((a, b) =>
        supabase
          .from("mdfe_emissoes")
          .select("serie, numero, situacao, placa, uf_inicio, uf_fim, valor_carga, qtd_cte, emitida_em, created_at, chave")
          .eq("empresa_id", empresaId)
          .eq("ambiente", "producao")
          .neq("situacao", "descartada")
          .gte("created_at", de)
          .lt("created_at", ate)
          .order("created_at")
          .range(a, b),
      ).then((l) => {
        for (const n of l) {
          notas.push({
            tipo: "mdfe",
            data: dataLocal(n.emitida_em ?? n.created_at),
            numero: `${n.numero}/${n.serie}`,
            cliente: `Placa ${n.placa}`,
            documento: "",
            valor: num(n.valor_carga),
            situacao: SITUACAO_MDFE[n.situacao as keyof typeof SITUACAO_MDFE]?.rotulo ?? n.situacao,
            valida: VALIDAS.has(n.situacao),
            cancelada: n.situacao === "cancelada",
            chave: n.chave ?? "",
            detalhe: `${n.uf_inicio} → ${n.uf_fim} · ${n.qtd_cte} CT-e`,
          });
        }
      }),
    );
  }
  await Promise.all(tarefas);
  return notas.sort((a, b) => a.data.localeCompare(b.data) || a.tipo.localeCompare(b.tipo) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
}

const NOTA_MDFE = "No MDF-e, o valor é o da carga transportada (não é faturamento).";

function relatorioNotas(notas: Nota[], p: ParametrosNotas, tipos: TipoNota[]): SecaoRelatorio[] {
  const porTipo = tipos
    .filter((t) => !p.nota || p.nota === t)
    .map((t) => {
      const l = notas.filter((n) => n.tipo === t);
      const validas = l.filter((n) => n.valida);
      return {
        t,
        emitidas: validas.length,
        valor: validas.reduce((s, n) => s.plus(n.valor), dec(0)),
        canceladas: l.filter((n) => n.cancelada).length,
        valorCanceladas: l.filter((n) => n.cancelada).reduce((s, n) => s.plus(n.valor), dec(0)),
        outras: l.filter((n) => !n.valida && !n.cancelada).length,
      };
    });
  const faturado = porTipo.filter((x) => x.t !== "mdfe").reduce((s, x) => s.plus(x.valor), dec(0));
  // Por mês × tipo (só notas válidas)
  const meses = [...new Set(notas.map((n) => n.data.slice(0, 7)))].sort();
  const tiposMes = porTipo.map((x) => x.t);
  const linhasMes: Celula[][] = meses.map((m) => [
    formatarCompetencia(`${m}-01`),
    ...tiposMes.map((t) => notas.filter((n) => n.tipo === t && n.valida && n.data.startsWith(m)).reduce((s, n) => s + n.valor, 0)),
  ]);
  return [
    {
      titulo: "Resumo por tipo de nota",
      aba: "Resumo",
      resumo: [
        { rotulo: "Notas emitidas (válidas)", valor: String(porTipo.reduce((s, x) => s + x.emitidas, 0)), tom: "sucesso" },
        { rotulo: "Faturado (sem MDF-e)", valor: formatarMoeda(faturado) },
        { rotulo: "Canceladas", valor: String(porTipo.reduce((s, x) => s + x.canceladas, 0)) },
        { rotulo: "Não emitidas (rejeitadas, sem resposta)", valor: String(porTipo.reduce((s, x) => s + x.outras, 0)), tom: porTipo.some((x) => x.outras) ? "alerta" : undefined },
      ],
      nota: `Notas emitidas pelo portal em produção (as de teste ficam de fora). Válidas: autorizadas, inclusive MDF-e encerrados. ${tipos.includes("mdfe") ? NOTA_MDFE : ""}`.trim(),
      colunas: [
        col("Tipo", "texto", "*", 16),
        col("Emitidas", "numero", 56, 12),
        col("Valor emitido", "moeda", 80, 16),
        col("Canceladas", "numero", 60, 12),
        col("Valor cancelado", "moeda", 80, 16),
        col("Não emitidas", "numero", 64, 14),
      ],
      linhas: porTipo.map((x) => [TIPOS_NOTA[x.t], x.emitidas, x.valor.toNumber(), x.canceladas, x.valorCanceladas.toNumber(), x.outras]),
      vazio: "Nenhuma nota no período.",
    },
    ...(meses.length > 1
      ? [
          {
            titulo: "Valor emitido por mês",
            aba: "Por mês",
            colunas: [col("Mês", "texto", "*", 18), ...tiposMes.map((t) => col(TIPOS_NOTA[t], "moeda" as const, 70, 16))],
            linhas: linhasMes,
            total: ["Total", ...tiposMes.map((t) => porTipo.find((x) => x.t === t)!.valor.toNumber())],
            vazio: "",
          } satisfies SecaoRelatorio,
        ]
      : []),
    {
      titulo: "Notas do período",
      aba: "Notas",
      colunas: [
        col("Data", "data", 44, 12),
        col("Tipo", "texto", 34, 8),
        col("Número", "texto", 46, 14),
        col("Cliente / tomador", "texto", "*", 34),
        col("CPF/CNPJ", "texto", 80, 20),
        col("Valor", "moeda", 60, 14),
        col("Situação", "texto", 58, 16),
        col("Detalhe", "texto", null, 40),
        col("Chave de acesso", "texto", null, 48),
      ],
      linhas: notas.map((n) => [n.data, TIPOS_NOTA[n.tipo], n.numero, n.cliente, n.documento, n.valor, n.situacao, n.detalhe, n.chave]),
      total: ["Total", null, `${notas.length} nota(s)`, null, null, notas.filter((n) => n.valida && n.tipo !== "mdfe").reduce((s, n) => s + n.valor, 0), "válidas", null, null],
      vazio: "Nenhuma nota no período.",
    },
  ];
}

function relatorioClientes(notas: Nota[]): SecaoRelatorio[] {
  const validas = notas.filter((n) => n.valida && n.tipo !== "mdfe");
  const mapa = new Map<string, { cliente: string; documento: string; qtd: Partial<Record<TipoNota, number>>; valor: number }>();
  for (const n of validas) {
    const chave = n.documento || n.cliente;
    const x = mapa.get(chave) ?? { cliente: n.cliente, documento: n.documento, qtd: {}, valor: 0 };
    x.qtd[n.tipo] = (x.qtd[n.tipo] ?? 0) + 1;
    x.valor += n.valor;
    mapa.set(chave, x);
  }
  const lista = [...mapa.values()].sort((a, b) => b.valor - a.valor);
  const total = lista.reduce((s, x) => s + x.valor, 0);
  const tipos = ORDEM_TIPOS_NOTA.filter((t) => t !== "mdfe" && validas.some((n) => n.tipo === t));
  return [
    {
      titulo: "Faturamento por cliente",
      aba: "Por cliente",
      resumo: [
        { rotulo: "Clientes", valor: String(lista.length) },
        { rotulo: "Faturado", valor: formatarMoeda(total) },
        { rotulo: "Maior cliente", valor: lista[0] ? `${((lista[0].valor / (total || 1)) * 100).toFixed(1).replace(".", ",")}% do total` : "—" },
      ],
      nota: "Só notas válidas (autorizadas). O MDF-e não entra: não é faturamento.",
      colunas: [
        col("Cliente / tomador", "texto", "*", 36),
        col("CPF/CNPJ", "texto", 84, 20),
        ...tipos.map((t) => col(TIPOS_NOTA[t], "numero" as const, 36, 9)),
        col("Valor", "moeda", 70, 16),
        col("% do total", "texto", 46, 11),
      ],
      linhas: lista.map((x) => [x.cliente, x.documento, ...tipos.map((t) => x.qtd[t] ?? 0), x.valor, total ? `${((x.valor / total) * 100).toFixed(1).replace(".", ",")}%` : "—"]),
      total: ["Total", null, ...tipos.map((t) => validas.filter((n) => n.tipo === t).length), total, "100%"],
      vazio: "Nenhuma nota válida no período.",
    },
  ];
}

export interface RelatorioNotas {
  titulo: string;
  subtitulo: string;
  arquivo: string;
  secoes: SecaoRelatorio[];
}

/** tipos: os tipos de nota que a pessoa pode ver nesta empresa. */
export async function montarRelatorioNotas(supabase: Cliente, empresaId: string, p: ParametrosNotas, tipos: TipoNota[]): Promise<RelatorioNotas> {
  const def = RELATORIOS_NOTAS[p.tipo];
  const visiveis = tipos.filter((t) => !p.nota || p.nota === t);
  const notas = await carregarNotas(supabase, empresaId, p, new Set(visiveis));
  const periodo = p.inicio === p.fim ? formatarData(p.inicio) : `${formatarData(p.inicio)} a ${formatarData(p.fim)}`;
  return {
    titulo: def.titulo,
    subtitulo: [p.nota ? TIPOS_NOTA[p.nota] : visiveis.map((t) => TIPOS_NOTA[t]).join(", "), periodo].filter(Boolean).join(" — "),
    arquivo: [p.tipo === "notas" ? "notas-emitidas" : "notas-por-cliente", p.nota, `${p.inicio}-a-${p.fim}`].filter(Boolean).join("-"),
    secoes: p.tipo === "notas" ? relatorioNotas(notas, p, visiveis) : relatorioClientes(notas),
  };
}

/** Tipos de nota que o acesso permite ver (as mesmas permissões das telas de emissão). */
export function tiposDeNotaPermitidos(pode: (permissao: string) => boolean): TipoNota[] {
  const t: TipoNota[] = [];
  if (pode("nfse.emitir") || pode("nfse.configurar")) t.push("nfse");
  if (pode("nfe.emitir") || pode("nfe.configurar")) t.push("nfe", "nfce");
  if (pode("cte.emitir") || pode("cte.configurar")) t.push("cte", "mdfe");
  return t;
}
