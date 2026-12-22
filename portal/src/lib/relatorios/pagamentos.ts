import "server-only";
import type { ContextoEmpresa } from "@/lib/auth/sessao";
import { somarDias, somarMeses, ultimoDiaDoMes } from "@/lib/competencia";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarCompetencia, formatarData } from "@/lib/formatos";
import { fraseAvisoVencimento } from "@/lib/vencimentos/avisos";
import { situacaoVencimento, TIPOS_VENCIMENTO } from "@/lib/vencimentos/rotulos";
import { buscarTudo } from "@/lib/supabase/paginar";
import { col, type Celula, type SecaoRelatorio } from "./secoes";

/**
 * Relatórios da Agenda de pagamentos (guias de impostos publicadas pelo
 * escritório, pagas e a pagar) e dos Vencimentos (certificado digital,
 * alvarás, licenças e certidões). Cada um respeita a ferramenta ligada para a
 * empresa e o acesso aos documentos (documentos.ver).
 */

type Cliente = ContextoEmpresa["supabase"];

export type TipoRelatorioPagamentos = "guias" | "vencimentos";
export const RELATORIOS_PAGAMENTOS: Record<TipoRelatorioPagamentos, { titulo: string; descricao: string; ferramenta: "agenda" | "vencimentos"; periodo: "intervalo" | "nenhum" }> = {
  guias: {
    titulo: "Guias de impostos",
    descricao:
      "As guias publicadas pelo escritório com vencimento no período: valor, situação (paga, vencida, a vencer), data e valor pago e se tem comprovante. Traz também as guias de antes do período ainda sem pagamento.",
    ferramenta: "agenda",
    periodo: "intervalo",
  },
  vencimentos: {
    titulo: "Certidões, alvarás e certificados",
    descricao: "Os documentos com validade da empresa (certificado digital, alvarás, licenças e certidões), do que vence primeiro ao último, com a situação de hoje e quem renova.",
    ferramenta: "vencimentos",
    periodo: "nenhum",
  },
};
export const ORDEM_RELATORIOS_PAGAMENTOS: TipoRelatorioPagamentos[] = ["guias", "vencimentos"];

export interface ParametrosPagamentos {
  tipo: TipoRelatorioPagamentos;
  inicio: string;
  fim: string;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Sem datas: o mês de hoje inteiro (as guias que ainda vão vencer também). */
export function lerParametrosPagamentos(sp: Record<string, string | undefined>, hoje: string): ParametrosPagamentos | { erro: string } {
  const tipo = sp.relatorio as TipoRelatorioPagamentos;
  if (!RELATORIOS_PAGAMENTOS[tipo]) return { erro: "Escolha o relatório." };
  const fim = sp.fim && DATA.test(sp.fim) ? sp.fim : ultimoDiaDoMes(hoje.slice(0, 7));
  const inicio = sp.inicio && DATA.test(sp.inicio) ? sp.inicio : `${fim.slice(0, 7)}-01`;
  if (inicio > fim) return { erro: "A data inicial é depois da final." };
  if (somarDias(inicio, 366) < fim) return { erro: "Escolha um período de até 1 ano." };
  return { tipo, inicio, fim };
}

interface Guia {
  titulo: string;
  competencia: string;
  vencimento: string;
  valor: number | null;
  pagoEm: string | null;
  valorPago: number | null;
  comprovante: boolean;
}

async function carregarGuias(supabase: Cliente, empresaId: string, de: string, ate: string): Promise<Guia[]> {
  const linhas = await buscarTudo((a, b) =>
    supabase
      .from("documentos")
      .select("id, titulo, nome_original, competencia, vencimento, valor, pagamento:guia_pagamentos!guia_pagamentos_guia_fk(pago_em, valor_pago, comprovante_documento_id)")
      .eq("empresa_id", empresaId)
      .eq("direcao", "escritorio")
      .eq("categoria_codigo", "esc_guia")
      .not("publicado_em", "is", null)
      .is("excluido_em", null)
      .gte("vencimento", de)
      .lte("vencimento", ate)
      .order("vencimento")
      .order("id")
      .range(a, b),
  );
  return linhas.map((g) => {
    const pg = (Array.isArray(g.pagamento) ? g.pagamento[0] : g.pagamento) as { pago_em: string; valor_pago: number | string | null; comprovante_documento_id: string | null } | null | undefined;
    return {
      titulo: g.titulo ?? g.nome_original,
      competencia: g.competencia,
      vencimento: g.vencimento as string,
      valor: g.valor == null ? null : Number(g.valor),
      pagoEm: pg?.pago_em ?? null,
      valorPago: pg ? (pg.valor_pago == null ? null : Number(pg.valor_pago)) : null,
      comprovante: Boolean(pg?.comprovante_documento_id),
    };
  });
}

const situacaoGuia = (g: Guia, hoje: string) =>
  g.pagoEm ? `Paga em ${formatarData(g.pagoEm)}` : g.vencimento < hoje ? "Vencida" : g.vencimento === hoje ? "Vence hoje" : "A vencer";
const soma = (l: Guia[], f: (g: Guia) => number | null) => l.reduce((s, g) => s.plus(dec(f(g) ?? 0)), dec(0));
// Pago: o valor informado no Paguei; sem ele, o valor da guia
const pago = (g: Guia) => (g.pagoEm ? (g.valorPago ?? g.valor) : 0);

const COLUNAS_GUIA = [
  col("Vencimento", "data", 50, 12),
  col("Guia", "texto", "*", 40),
  col("Competência", "texto", 52, 12),
  col("Valor", "moeda", 62, 14),
  col("Situação", "texto", 84, 20),
  col("Valor pago", "moeda", 62, 14),
  col("Comprovante", "texto", null, 13),
];
const linhaGuia = (g: Guia, hoje: string): Celula[] => [
  g.vencimento,
  g.titulo,
  formatarCompetencia(g.competencia),
  g.valor,
  situacaoGuia(g, hoje),
  g.pagoEm ? pago(g) : null,
  g.pagoEm ? (g.comprovante ? "Enviado" : "Não enviado") : "",
];

async function relatorioGuias(supabase: Cliente, empresaId: string, p: ParametrosPagamentos, hoje: string): Promise<SecaoRelatorio[]> {
  // As do período e as dos 12 meses antes (para as atrasadas sem pagamento)
  const todas = await carregarGuias(supabase, empresaId, somarMeses(p.inicio, -12), p.fim);
  const guias = todas.filter((g) => g.vencimento >= p.inicio);
  const atrasadas = todas.filter((g) => g.vencimento < p.inicio && !g.pagoEm);
  const pagas = guias.filter((g) => g.pagoEm);
  const aPagar = guias.filter((g) => !g.pagoEm);
  const vencidas = aPagar.filter((g) => g.vencimento < hoje);
  const semValor = guias.filter((g) => g.valor == null).length;
  const meses = [...new Set(guias.map((g) => g.vencimento.slice(0, 7)))].sort();

  const secoes: SecaoRelatorio[] = [
    {
      titulo: "Guias do período",
      aba: "Guias",
      resumo: [
        { rotulo: `Guias (${guias.length})`, valor: formatarMoeda(soma(guias, (g) => g.valor)) },
        { rotulo: `Pagas (${pagas.length})`, valor: formatarMoeda(soma(pagas, pago)), tom: "sucesso" },
        { rotulo: `A pagar (${aPagar.length})`, valor: formatarMoeda(soma(aPagar, (g) => g.valor)), tom: aPagar.length ? "alerta" : undefined },
        { rotulo: `Vencidas sem pagamento (${vencidas.length})`, valor: formatarMoeda(soma(vencidas, (g) => g.valor)), tom: vencidas.length ? "perigo" : undefined },
      ],
      nota: [
        "Guias publicadas pelo escritório, pela data de vencimento. Paga: quando alguém da empresa tocou em Paguei na Agenda de pagamentos.",
        semValor ? `${semValor} guia(s) sem o valor informado.` : "",
      ]
        .filter(Boolean)
        .join(" "),
      colunas: COLUNAS_GUIA,
      linhas: guias.map((g) => linhaGuia(g, hoje)),
      total: ["Total", `${guias.length} guia(s)`, null, soma(guias, (g) => g.valor).toNumber(), null, soma(pagas, pago).toNumber(), null],
      vazio: "Nenhuma guia com vencimento no período.",
    },
  ];
  if (meses.length > 1) {
    secoes.push({
      titulo: "Total por mês de vencimento",
      aba: "Por mês",
      colunas: [col("Mês", "texto", "*", 18), col("Guias", "numero", 50, 10), col("Valor", "moeda", 80, 16), col("Pago", "moeda", 80, 16), col("A pagar", "moeda", 80, 16)],
      linhas: meses.map((m) => {
        const l = guias.filter((g) => g.vencimento.startsWith(m));
        return [formatarCompetencia(`${m}-01`), l.length, soma(l, (g) => g.valor).toNumber(), soma(l, pago).toNumber(), soma(l.filter((g) => !g.pagoEm), (g) => g.valor).toNumber()];
      }),
      total: ["Total", guias.length, soma(guias, (g) => g.valor).toNumber(), soma(pagas, pago).toNumber(), soma(aPagar, (g) => g.valor).toNumber()],
      vazio: "",
    });
  }
  if (atrasadas.length) {
    secoes.push({
      titulo: "Guias de antes do período sem pagamento informado",
      aba: "Atrasadas",
      nota: "Vencimento nos 12 meses antes do período. Se já pagou, toque em Paguei na Agenda de pagamentos; se não, fale com o escritório sobre juros e multa.",
      colunas: COLUNAS_GUIA,
      linhas: atrasadas.map((g) => linhaGuia(g, hoje)),
      total: ["Total", `${atrasadas.length} guia(s)`, null, soma(atrasadas, (g) => g.valor).toNumber(), null, null, null],
      vazio: "",
    });
  }
  return secoes;
}

async function relatorioVencimentos(supabase: Cliente, empresaId: string, hoje: string): Promise<SecaoRelatorio[]> {
  const { data, error } = await supabase
    .from("vencimentos")
    .select("tipo, descricao, numero, orgao, emissao, validade, responsavel, situacao, observacao, documento:documentos!vencimentos_documento_fk(nome_original, titulo)")
    .eq("empresa_id", empresaId)
    .order("validade")
    .order("descricao")
    .limit(2000);
  if (error) throw error;
  const lista = (data ?? []).map((v) => {
    const anexo = v.documento as unknown as { nome_original: string; titulo: string | null } | null;
    return { ...v, s: situacaoVencimento(v.validade, hoje), anexo: anexo ? (anexo.titulo ?? anexo.nome_original) : "" };
  });
  const ativos = lista.filter((v) => v.situacao === "ativo");
  const arquivados = lista.filter((v) => v.situacao !== "ativo");
  const conta = (...s: string[]) => ativos.filter((v) => s.includes(v.s.situacao)).length;
  const vencidos = conta("vencido", "vence_hoje");
  const em15 = conta("proximo");
  const colunas = [
    col("Documento", "texto", "*", 34),
    col("Tipo", "texto", 110, 30),
    col("Validade", "data", 50, 12),
    col("Situação", "texto", 78, 18),
    col("Quem renova", "texto", 56, 14),
    col("Número", "texto", null, 18),
    col("Órgão", "texto", null, 22),
    col("Emissão", "data", null, 12),
    col("Arquivo anexado", "texto", null, 30),
    col("Observação", "texto", null, 40),
  ];
  const linha = (v: (typeof lista)[number], comSituacao: boolean): Celula[] => [
    v.descricao,
    TIPOS_VENCIMENTO[v.tipo]?.rotulo ?? v.tipo,
    v.validade,
    comSituacao ? v.s.rotulo : "Arquivado",
    v.responsavel === "cliente" ? "A empresa" : "Escritório",
    v.numero ?? "",
    v.orgao ?? "",
    v.emissao ?? "",
    v.anexo,
    v.observacao ?? "",
  ];
  const secoes: SecaoRelatorio[] = [
    {
      titulo: "Documentos com validade",
      aba: "Vencimentos",
      resumo: [
        { rotulo: "Vencidos ou vencendo hoje", valor: String(vencidos), tom: vencidos ? "perigo" : "sucesso" },
        { rotulo: "Vencem em até 15 dias", valor: String(em15), tom: em15 ? "alerta" : undefined },
        { rotulo: "Vencem em 16 a 30 dias", valor: String(conta("atencao")) },
        { rotulo: "Em dia", valor: String(conta("em_dia")), tom: "sucesso" },
      ],
      nota: `Situação em ${formatarData(hoje)}. ${await fraseAvisoVencimento(supabase)} No Excel: número, órgão, emissão, arquivo anexado e observação.`,
      colunas,
      linhas: ativos.map((v) => linha(v, true)),
      vazio: "Nenhum vencimento cadastrado. Cadastre o certificado digital, o alvará, as licenças e as certidões no menu Vencimentos.",
    },
  ];
  if (arquivados.length) {
    secoes.push({
      titulo: "Arquivados (renovados ou que não valem mais)",
      aba: "Arquivados",
      colunas,
      linhas: arquivados.map((v) => linha(v, false)),
      vazio: "",
    });
  }
  return secoes;
}

export interface RelatorioPagamentos {
  titulo: string;
  subtitulo: string;
  arquivo: string;
  secoes: SecaoRelatorio[];
}

export async function montarRelatorioPagamentos(supabase: Cliente, empresaId: string, p: ParametrosPagamentos, hoje: string): Promise<RelatorioPagamentos> {
  const def = RELATORIOS_PAGAMENTOS[p.tipo];
  if (p.tipo === "vencimentos") {
    return { titulo: def.titulo, subtitulo: `Posição em ${formatarData(hoje)}`, arquivo: `vencimentos-${hoje}`, secoes: await relatorioVencimentos(supabase, empresaId, hoje) };
  }
  const mesInteiro = p.inicio.endsWith("-01") && p.fim === ultimoDiaDoMes(p.inicio.slice(0, 7));
  return {
    titulo: def.titulo,
    subtitulo: `Vencimento ${mesInteiro ? `em ${formatarCompetencia(p.inicio, true)}` : `de ${formatarData(p.inicio)} a ${formatarData(p.fim)}`}`,
    arquivo: `guias-${p.inicio}-a-${p.fim}`,
    secoes: await relatorioGuias(supabase, empresaId, p, hoje),
  };
}
