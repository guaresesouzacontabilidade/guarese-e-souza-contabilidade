import "server-only";
import type { Content, TableCell } from "pdfmake/interfaces";
import type ExcelJS from "exceljs";
import type { ContextoEmpresa } from "@/lib/auth/sessao";
import { somarDias } from "@/lib/competencia";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarData, formatarDataHora, formatarDocumento } from "@/lib/formatos";
import { TIPOS_CONTA } from "@/lib/rotulos";
import { buscarTudo } from "@/lib/supabase/paginar";
import { MOEDA, cabecalhoPlanilha, type InfoPlanilha } from "./excel";
import { COR, moeda, tabela } from "./pdf";

/**
 * Relatórios de bancos e conciliação (PDF para imprimir e Excel): extrato da
 * conta pelo portal, saldos das contas, conferência da conciliação bancária,
 * movimentos do extrato importado e transferências entre contas. Tudo lido com
 * o acesso de quem pede (o banco só entrega os dados da própria empresa).
 */

type Cliente = ContextoEmpresa["supabase"];

export type TipoRelatorioBanco = "extrato" | "saldos" | "conciliacao" | "movimentos" | "transferencias";

export const RELATORIOS_BANCO: Record<TipoRelatorioBanco, { titulo: string; descricao: string; conta: "obrigatoria" | "opcional" | "nenhuma"; periodo: "intervalo" | "data" }> = {
  conciliacao: {
    titulo: "Conciliação bancária",
    descricao: "Saldo do banco × saldo do portal, o que está no banco e não no portal, o que está no portal e não no banco e os itens ignorados.",
    conta: "obrigatoria",
    periodo: "intervalo",
  },
  extrato: {
    titulo: "Extrato da conta (pelo portal)",
    descricao: "Saldo no início, cada entrada e saída com o saldo do dia, o saldo final e o que já foi conferido com o banco.",
    conta: "opcional",
    periodo: "intervalo",
  },
  saldos: {
    titulo: "Saldos das contas",
    descricao: "Cada banco, caixa, cartão e maquininha: saldo no portal, último saldo do extrato, diferença e até quando está conciliado.",
    conta: "nenhuma",
    periodo: "data",
  },
  movimentos: {
    titulo: "Movimentos do extrato importado",
    descricao: "Todas as linhas do extrato do banco, com a situação (conciliado, pendente ou ignorado), a que foram ligadas e quem conciliou.",
    conta: "opcional",
    periodo: "intervalo",
  },
  transferencias: {
    titulo: "Transferências entre contas",
    descricao: "As transferências do período: de qual conta, para qual, o valor e se já foram conferidas com o banco.",
    conta: "opcional",
    periodo: "intervalo",
  },
};

export const ORDEM_RELATORIOS_BANCO: TipoRelatorioBanco[] = ["conciliacao", "extrato", "saldos", "movimentos", "transferencias"];

export interface ParametrosBanco {
  tipo: TipoRelatorioBanco;
  conta: string | null;
  inicio: string;
  fim: string;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** Lê e confere os filtros (o período padrão é o mês até hoje). */
export function lerParametrosBanco(sp: Record<string, string | undefined>, hoje: string): ParametrosBanco | { erro: string } {
  const tipo = sp.relatorio as TipoRelatorioBanco;
  if (!RELATORIOS_BANCO[tipo]) return { erro: "Escolha o relatório." };
  const conta = sp.conta && UUID.test(sp.conta) ? sp.conta : null;
  if (RELATORIOS_BANCO[tipo].conta === "obrigatoria" && !conta) return { erro: "Escolha a conta." };
  const fim = sp.fim && DATA.test(sp.fim) ? sp.fim : hoje;
  const inicio = sp.inicio && DATA.test(sp.inicio) ? sp.inicio : `${fim.slice(0, 7)}-01`;
  if (inicio > fim) return { erro: "A data inicial é depois da final." };
  if (RELATORIOS_BANCO[tipo].periodo === "intervalo" && somarDias(inicio, 366) < fim) return { erro: "Escolha um período de até 1 ano." };
  return { tipo, conta, inicio, fim };
}

// ----------------------------------------------------------------------------
// Estrutura comum: seções com resumo e tabela (vira PDF e Excel)
// ----------------------------------------------------------------------------

type TipoColuna = "texto" | "data" | "moeda" | "numero";
export interface ColunaRelatorio {
  titulo: string;
  tipo: TipoColuna;
  /** Largura no PDF (pontos ou "*"); null: só no Excel (a folha em pé não comporta) */
  pdf: number | "*" | null;
  /** Largura no Excel (caracteres) */
  excel: number;
}
export type Celula = string | number | null;
export interface SecaoRelatorio {
  titulo: string;
  /** Nome curto da aba no Excel (até 31 letras) */
  aba?: string;
  nota?: string;
  resumo?: { rotulo: string; valor: string; tom?: "perigo" | "sucesso" | "alerta" }[];
  colunas: ColunaRelatorio[];
  linhas: Celula[][];
  total?: Celula[];
  vazio: string;
}
export interface RelatorioBanco {
  titulo: string;
  subtitulo: string;
  arquivo: string;
  secoes: SecaoRelatorio[];
}

const col = (titulo: string, tipo: TipoColuna, pdf: number | "*" | null, excel: number): ColunaRelatorio => ({ titulo, tipo, pdf, excel });
const num = (v: unknown) => dec((v as string | number | null) ?? 0).toNumber();
const periodoTexto = (p: ParametrosBanco) => (p.inicio === p.fim ? formatarData(p.inicio) : `${formatarData(p.inicio)} a ${formatarData(p.fim)}`);
const nomeDe = (x: unknown) => (x as { nome?: string } | null)?.nome ?? null;

const TIPOS_TRANSF: Record<string, string> = {
  transferencia: "Transferência",
  pagamento_fatura_cartao: "Pagamento de fatura",
  aplicacao: "Aplicação",
  resgate: "Resgate",
  repasse_adquirente: "Repasse da maquininha",
};

interface ContaInfo {
  id: string;
  nome: string;
  tipo: string;
  saldo_inicial: number | string;
  saldo_inicial_data: string;
  ativa: boolean;
  compoe_saldo_disponivel: boolean;
}

async function carregarContas(supabase: Cliente, empresaId: string): Promise<ContaInfo[]> {
  const { data, error } = await supabase
    .from("contas_financeiras")
    .select("id, nome, tipo, saldo_inicial, saldo_inicial_data, ativa, compoe_saldo_disponivel")
    .eq("empresa_id", empresaId)
    .order("ativa", { ascending: false })
    .order("nome");
  if (error) throw new Error(error.message);
  return (data ?? []) as ContaInfo[];
}

/** Saldo da conta no fim do dia (null antes da data do saldo inicial). */
async function saldoEm(supabase: Cliente, contaId: string, data: string): Promise<number | null> {
  const { data: v, error } = await supabase.rpc("saldo_conta", { p_conta_id: contaId, p_data: data });
  if (error) throw new Error(error.message);
  return v === null || v === undefined ? null : Number(v);
}

interface MovPortal {
  data: string;
  descricao: string;
  quem: string;
  categoria: string;
  valor: number;
  conferido: boolean;
}

/** Pagamentos, recebimentos e transferências da conta no período (a partir do dia seguinte ao saldo inicial). */
async function movimentosDoPortal(supabase: Cliente, empresaId: string, conta: ContaInfo, inicio: string, fim: string, nomesContas: Map<string, string>) {
  const de = inicio > conta.saldo_inicial_data ? inicio : somarDias(conta.saldo_inicial_data, 1);
  if (de > fim) return [] as MovPortal[];
  const [baixas, transf] = await Promise.all([
    buscarTudo((a, b) =>
      supabase
        .from("baixas")
        .select(
          "id, data_pagamento, tipo, valor_total, conciliacao_id, lancamento:lancamentos!baixas_empresa_id_lancamento_id_fkey(descricao, numero_documento, contraparte:contrapartes!lancamentos_empresa_id_contraparte_id_fkey(nome), categoria:categorias_financeiras!lancamentos_empresa_id_categoria_id_fkey(codigo, nome))",
        )
        .eq("empresa_id", empresaId)
        .eq("conta_financeira_id", conta.id)
        .gte("data_pagamento", de)
        .lte("data_pagamento", fim)
        .order("data_pagamento")
        .order("id")
        .range(a, b),
    ),
    buscarTudo((a, b) =>
      supabase
        .from("transferencias")
        .select("id, data, valor, tipo, descricao, conciliacao_id, conta_origem_id, conta_destino_id")
        .eq("empresa_id", empresaId)
        .or(`conta_origem_id.eq.${conta.id},conta_destino_id.eq.${conta.id}`)
        .gte("data", de)
        .lte("data", fim)
        .order("data")
        .order("id")
        .range(a, b),
    ),
  ]);
  // Conferido com o banco: ligado a uma linha do extrato numa conciliação confirmada
  const conferidas = new Set<string>();
  const marcar = async (coluna: "baixa_id" | "transferencia_id", ids: string[]) => {
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabase
        .from("conciliacao_itens")
        .select("baixa_id, transferencia_id, conciliacao:conciliacoes!conciliacao_itens_empresa_id_conciliacao_id_fkey(status)")
        .eq("empresa_id", empresaId)
        .eq("ativo", true)
        .in(coluna, ids.slice(i, i + 200));
      for (const it of data ?? []) {
        if ((it.conciliacao as unknown as { status: string } | null)?.status !== "confirmada") continue;
        const id = coluna === "baixa_id" ? it.baixa_id : it.transferencia_id;
        if (id) conferidas.add(id);
      }
    }
  };
  await Promise.all([marcar("baixa_id", baixas.filter((b) => !b.conciliacao_id).map((b) => b.id)), marcar("transferencia_id", transf.filter((t) => !t.conciliacao_id).map((t) => t.id))]);
  const lista: MovPortal[] = [];
  for (const b of baixas) {
    const l = b.lancamento as unknown as { descricao: string; numero_documento: string | null; contraparte: { nome: string } | null; categoria: { codigo: string; nome: string } | null } | null;
    lista.push({
      data: b.data_pagamento,
      descricao: [l?.descricao ?? "Pagamento", l?.numero_documento ? `doc. ${l.numero_documento}` : null].filter(Boolean).join(" · "),
      quem: l?.contraparte?.nome ?? "",
      categoria: l?.categoria?.nome ?? "",
      valor: b.tipo === "receber" ? num(b.valor_total) : -num(b.valor_total),
      conferido: Boolean(b.conciliacao_id) || conferidas.has(b.id),
    });
  }
  for (const t of transf) {
    const sai = t.conta_origem_id === conta.id;
    const outra = nomesContas.get(sai ? t.conta_destino_id : t.conta_origem_id) ?? "outra conta";
    lista.push({
      data: t.data,
      descricao: `${TIPOS_TRANSF[t.tipo] ?? "Transferência"} ${sai ? "para" : "de"} ${outra}${t.descricao ? ` · ${t.descricao}` : ""}`,
      quem: "",
      categoria: "Transferência entre contas",
      valor: sai ? -num(t.valor) : num(t.valor),
      conferido: Boolean(t.conciliacao_id) || conferidas.has(t.id),
    });
  }
  return lista.sort((x, y) => x.data.localeCompare(y.data));
}

// ----------------------------------------------------------------------------
// 1. Extrato da conta (pelo portal)
// ----------------------------------------------------------------------------
async function relatorioExtrato(supabase: Cliente, empresaId: string, p: ParametrosBanco, contas: ContaInfo[]): Promise<SecaoRelatorio[]> {
  const nomes = new Map(contas.map((c) => [c.id, c.nome]));
  const escolhidas = p.conta ? contas.filter((c) => c.id === p.conta) : contas.filter((c) => c.ativa);
  const secoes: SecaoRelatorio[] = [];
  for (const c of escolhidas) {
    const anterior = await saldoEm(supabase, c.id, somarDias(p.inicio, -1));
    const abertura = anterior ?? num(c.saldo_inicial);
    const rotuloAbertura = anterior === null ? `Saldo inicial da conta (fim de ${formatarData(c.saldo_inicial_data)})` : `Saldo em ${formatarData(somarDias(p.inicio, -1))}`;
    const movs = await movimentosDoPortal(supabase, empresaId, c, p.inicio, p.fim, nomes);
    let saldo = dec(abertura);
    let entradas = dec(0);
    let saidas = dec(0);
    const linhas: Celula[][] = [[null, rotuloAbertura, null, null, null, null, saldo.toNumber(), null]];
    for (const m of movs) {
      saldo = saldo.plus(m.valor);
      if (m.valor >= 0) entradas = entradas.plus(m.valor);
      else saidas = saidas.plus(-m.valor);
      linhas.push([m.data, m.descricao, m.quem, m.categoria, m.valor >= 0 ? m.valor : null, m.valor < 0 ? -m.valor : null, saldo.toNumber(), m.conferido ? "Sim" : "Não"]);
    }
    const conferidos = movs.filter((m) => m.conferido).length;
    secoes.push({
      titulo: `${c.nome} (${TIPOS_CONTA[c.tipo] ?? c.tipo})`,
      aba: c.nome,
      resumo: [
        { rotulo: "Saldo no início", valor: formatarMoeda(abertura) },
        { rotulo: "Entradas", valor: formatarMoeda(entradas), tom: "sucesso" },
        { rotulo: "Saídas", valor: formatarMoeda(saidas), tom: "perigo" },
        { rotulo: "Saldo no fim", valor: formatarMoeda(saldo), tom: saldo.lt(0) ? "perigo" : undefined },
        { rotulo: "Conferidos com o banco", valor: `${conferidos} de ${movs.length}` },
      ],
      nota: anterior === null && p.inicio <= c.saldo_inicial_data
        ? `O saldo inicial desta conta é o do fim de ${formatarData(c.saldo_inicial_data)}: o que tem data até esse dia já está dentro dele.`
        : undefined,
      colunas: [
        col("Data", "data", 40, 12),
        col("Descrição", "texto", "*", 44),
        col("Cliente/fornecedor", "texto", 70, 28),
        col("Conta do plano", "texto", 62, 28),
        col("Entrada", "moeda", 50, 14),
        col("Saída", "moeda", 50, 14),
        col("Saldo", "moeda", 54, 14),
        col("Conferido", "texto", 40, 11),
      ],
      linhas,
      total: ["Total", `${movs.length} movimento(s)`, null, null, entradas.toNumber(), saidas.toNumber(), saldo.toNumber(), `${conferidos}/${movs.length}`],
      vazio: "Nenhum movimento no período.",
    });
  }
  return secoes;
}

// ----------------------------------------------------------------------------
// 2. Saldos das contas numa data
// ----------------------------------------------------------------------------
async function relatorioSaldos(supabase: Cliente, empresaId: string, p: ParametrosBanco): Promise<SecaoRelatorio[]> {
  const { data, error } = await supabase.rpc("saldos_contas", { p_empresa_id: empresaId, p_data: p.fim });
  if (error) throw new Error(error.message);
  const lista = data ?? [];
  let disponivel = dec(0);
  let pendentes = 0;
  const linhas: Celula[][] = lista.map((s) => {
    if (s.compoe_saldo_disponivel) disponivel = disponivel.plus(dec(s.saldo_sistema ?? 0));
    pendentes += Number(s.movimentos_pendentes ?? 0);
    const dif = s.saldo_extrato != null && s.saldo_sistema != null ? dec(s.saldo_sistema).minus(dec(s.saldo_extrato)).toNumber() : null;
    return [
      `${s.nome}${s.compoe_saldo_disponivel ? "" : " (fora do disponível)"}`,
      TIPOS_CONTA[s.tipo] ?? s.tipo,
      s.saldo_sistema == null ? null : num(s.saldo_sistema),
      s.saldo_extrato == null ? null : num(s.saldo_extrato),
      s.saldo_extrato_data,
      dif,
      s.conciliado_ate,
      Number(s.movimentos_pendentes ?? 0),
    ];
  });
  return [
    {
      titulo: `Saldos em ${formatarData(p.fim)}`,
      resumo: [
        { rotulo: "Disponível (bancos e caixa)", valor: formatarMoeda(disponivel) },
        { rotulo: "Contas", valor: String(lista.length) },
        { rotulo: "Itens do extrato a conciliar", valor: String(pendentes), tom: pendentes ? "alerta" : "sucesso" },
      ],
      nota: "Saldo no portal: saldo inicial + pagamentos, recebimentos e transferências até a data. Diferença: saldo no portal menos o último saldo informado pelo banco (na data do extrato).",
      colunas: [
        col("Conta", "texto", "*", 36),
        col("Tipo", "texto", 70, 18),
        col("Saldo no portal", "moeda", 64, 16),
        col("Último saldo do extrato", "moeda", 64, 18),
        col("Extrato em", "data", 46, 12),
        col("Diferença", "moeda", 58, 14),
        col("Conciliado até", "data", 50, 14),
        col("A conciliar", "numero", 40, 12),
      ],
      linhas,
      total: ["Disponível", null, disponivel.toNumber(), null, null, null, null, pendentes],
      vazio: "Nenhuma conta cadastrada.",
    },
  ];
}

// ----------------------------------------------------------------------------
// 3. Conciliação bancária (conferência de uma conta)
// ----------------------------------------------------------------------------
interface MovBanco {
  id: string;
  data: string;
  valor: number | string;
  descricao: string;
  documento_contraparte: string | null;
  status_conciliacao: string;
  ignorado_motivo: string | null;
  ignorado_em: string | null;
  ignorador: { nome: string } | null;
  conta_financeira_id: string;
}

async function movimentosDoBanco(supabase: Cliente, empresaId: string, conta: string | null, inicio: string, fim: string): Promise<MovBanco[]> {
  return (await buscarTudo((a, b) => {
    let q = supabase
      .from("movimentos_bancarios")
      .select("id, data, valor, descricao, documento_contraparte, status_conciliacao, ignorado_motivo, ignorado_em, conta_financeira_id, ignorador:perfis!movimentos_bancarios_ignorado_por_fkey(nome)")
      .eq("empresa_id", empresaId)
      .gte("data", inicio)
      .lte("data", fim);
    if (conta) q = q.eq("conta_financeira_id", conta);
    return q.order("data").order("id").range(a, b);
  })) as unknown as MovBanco[];
}

async function relatorioConciliacao(supabase: Cliente, empresaId: string, p: ParametrosBanco, contas: ContaInfo[]): Promise<SecaoRelatorio[]> {
  const conta = contas.find((c) => c.id === p.conta);
  if (!conta) throw new Error("Conta não encontrada.");
  const nomes = new Map(contas.map((c) => [c.id, c.nome]));
  const [movs, portal, { data: imp }] = await Promise.all([
    movimentosDoBanco(supabase, empresaId, conta.id, p.inicio, p.fim),
    movimentosDoPortal(supabase, empresaId, conta, p.inicio, p.fim, nomes),
    supabase
      .from("importacoes")
      .select("saldo_final_extrato, data_saldo_final")
      .eq("empresa_id", empresaId)
      .eq("conta_financeira_id", conta.id)
      .eq("status", "concluida")
      .not("saldo_final_extrato", "is", null)
      .lte("data_saldo_final", p.fim)
      .order("data_saldo_final", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const saldoBanco = imp?.saldo_final_extrato != null ? num(imp.saldo_final_extrato) : null;
  const dataBanco = imp?.data_saldo_final ?? null;
  const saldoPortalBanco = dataBanco ? await saldoEm(supabase, conta.id, dataBanco) : null;
  const saldoPortalFim = (await saldoEm(supabase, conta.id, p.fim)) ?? num(conta.saldo_inicial);
  const soma = (l: MovBanco[]) => l.reduce((s, m) => s.plus(dec(m.valor)), dec(0));
  const conciliados = movs.filter((m) => m.status_conciliacao === "conciliado");
  const pendentes = movs.filter((m) => m.status_conciliacao === "pendente");
  const ignorados = movs.filter((m) => m.status_conciliacao === "ignorado");
  const semPar = portal.filter((m) => !m.conferido);
  const somaSemPar = semPar.reduce((s, m) => s.plus(m.valor), dec(0));
  const diferenca = saldoBanco != null && saldoPortalBanco != null ? dec(saldoPortalBanco).minus(saldoBanco) : null;

  const colunasBanco = [col("Data", "data", 46, 12), col("Descrição no extrato", "texto", "*", 50), col("CPF/CNPJ", "texto", 80, 20), col("Valor", "moeda", 64, 16)];
  return [
    {
      titulo: "Resumo",
      resumo: [
        { rotulo: dataBanco ? `Saldo do banco em ${formatarData(dataBanco)}` : "Saldo do banco", valor: saldoBanco != null ? formatarMoeda(saldoBanco) : "sem extrato com saldo" },
        { rotulo: dataBanco ? `Saldo do portal em ${formatarData(dataBanco)}` : "Saldo do portal", valor: saldoPortalBanco != null ? formatarMoeda(saldoPortalBanco) : "—" },
        {
          rotulo: "Diferença",
          valor: diferenca == null ? "—" : diferenca.isZero() ? "Bateu" : formatarMoeda(diferenca),
          tom: diferenca == null ? undefined : diferenca.isZero() ? "sucesso" : "perigo",
        },
        { rotulo: `Saldo do portal em ${formatarData(p.fim)}`, valor: formatarMoeda(saldoPortalFim) },
      ],
      nota: "Diferença = saldo do portal menos o saldo informado pelo banco no último extrato importado. Quando não bate, olhe as listas abaixo: o que está no banco e não no portal e o que está no portal e não no banco.",
      colunas: [col("Situação no período", "texto", "*", 44), col("Quantidade", "numero", 60, 14), col("Valor", "moeda", 80, 16)],
      linhas: [
        ["Itens do extrato conciliados", conciliados.length, soma(conciliados).toNumber()],
        ["No banco e ainda não no portal (pendentes)", pendentes.length, soma(pendentes).toNumber()],
        ["No portal e não no extrato do banco", semPar.length, somaSemPar.toNumber()],
        ["Itens do extrato ignorados", ignorados.length, soma(ignorados).toNumber()],
      ],
      vazio: "Nada no período.",
    },
    {
      titulo: "No banco e ainda não no portal",
      aba: "No banco, não no portal",
      nota: "Linhas do extrato importado que ainda não foram ligadas a nenhum pagamento, recebimento ou transferência do portal.",
      colunas: colunasBanco,
      linhas: pendentes.map((m) => [m.data, m.descricao, m.documento_contraparte ? formatarDocumento(m.documento_contraparte) : "", num(m.valor)]),
      total: pendentes.length ? ["Total", `${pendentes.length} item(ns)`, null, soma(pendentes).toNumber()] : undefined,
      vazio: "Nenhum item pendente no extrato.",
    },
    {
      titulo: "No portal e não no extrato do banco",
      aba: "No portal, não no banco",
      nota: "Pagamentos, recebimentos e transferências desta conta lançados no portal que ainda não foram conferidos com uma linha do extrato.",
      colunas: [col("Data", "data", 46, 12), col("Descrição", "texto", "*", 50), col("Cliente/fornecedor", "texto", 100, 28), col("Valor", "moeda", 64, 16)],
      linhas: semPar.map((m) => [m.data, m.descricao, m.quem, m.valor]),
      total: semPar.length ? ["Total", `${semPar.length} item(ns)`, null, somaSemPar.toNumber()] : undefined,
      vazio: "Tudo o que está no portal foi conferido com o banco.",
    },
    {
      titulo: "Itens do extrato ignorados",
      aba: "Ignorados",
      colunas: [col("Data", "data", 46, 12), col("Descrição no extrato", "texto", "*", 44), col("Valor", "moeda", 60, 16), col("Motivo", "texto", 110, 36), col("Quem e quando", "texto", 90, 26)],
      linhas: ignorados.map((m) => [
        m.data,
        m.descricao,
        num(m.valor),
        m.ignorado_motivo ?? "",
        [nomeDe(m.ignorador), m.ignorado_em ? formatarDataHora(m.ignorado_em) : null].filter(Boolean).join(" · "),
      ]),
      vazio: "Nenhum item ignorado.",
    },
  ];
}

// ----------------------------------------------------------------------------
// 4. Movimentos do extrato importado
// ----------------------------------------------------------------------------
async function relatorioMovimentos(supabase: Cliente, empresaId: string, p: ParametrosBanco, contas: ContaInfo[]): Promise<SecaoRelatorio[]> {
  const nomes = new Map(contas.map((c) => [c.id, c.nome]));
  const movs = await movimentosDoBanco(supabase, empresaId, p.conta, p.inicio, p.fim);
  // A que cada linha foi ligada e quem conciliou
  const ligacao = new Map<string, { quem: string; quando: string | null; alvo: string }>();
  const conciliados = movs.filter((m) => m.status_conciliacao === "conciliado").map((m) => m.id);
  for (let i = 0; i < conciliados.length; i += 200) {
    const parte = conciliados.slice(i, i + 200);
    const { data: itens } = await supabase
      .from("conciliacao_itens")
      .select("movimento_id, conciliacao_id")
      .eq("empresa_id", empresaId)
      .eq("ativo", true)
      .in("movimento_id", parte);
    const concIds = [...new Set((itens ?? []).map((x) => x.conciliacao_id))];
    if (!concIds.length) continue;
    const [{ data: concs }, { data: alvos }] = await Promise.all([
      supabase.from("conciliacoes").select("id, tipo, confirmada_em, confirmador:perfis!conciliacoes_confirmada_por_fkey(nome)").in("id", concIds),
      supabase
        .from("conciliacao_itens")
        .select(
          "conciliacao_id, lancamento:lancamentos!conciliacao_itens_empresa_id_lancamento_id_fkey(descricao), baixa:baixas!conciliacao_itens_empresa_id_baixa_id_fkey(lancamento:lancamentos!baixas_empresa_id_lancamento_id_fkey(descricao)), transferencia:transferencias!conciliacao_itens_empresa_id_transferencia_id_fkey(descricao, tipo)",
        )
        .in("conciliacao_id", concIds)
        .is("movimento_id", null),
    ]);
    const descr = new Map<string, string[]>();
    for (const a of alvos ?? []) {
      const d =
        (a.lancamento as unknown as { descricao: string } | null)?.descricao ??
        (a.baixa as unknown as { lancamento: { descricao: string } | null } | null)?.lancamento?.descricao ??
        ((a.transferencia as unknown as { descricao: string | null; tipo: string } | null)
          ? (a.transferencia as unknown as { descricao: string | null; tipo: string }).descricao || TIPOS_TRANSF[(a.transferencia as unknown as { tipo: string }).tipo] || "Transferência"
          : null);
      if (d) descr.set(a.conciliacao_id, [...(descr.get(a.conciliacao_id) ?? []), d]);
    }
    const porConc = new Map((concs ?? []).map((c) => [c.id, c]));
    for (const it of itens ?? []) {
      const c = porConc.get(it.conciliacao_id);
      if (!it.movimento_id) continue;
      ligacao.set(it.movimento_id, {
        quem: nomeDe(c?.confirmador) ?? "",
        quando: c?.confirmada_em ?? null,
        alvo: (descr.get(it.conciliacao_id) ?? []).join("; ") || (c?.tipo === "classificacao" ? "Lançado a partir do extrato" : ""),
      });
    }
  }
  const SITUACAO: Record<string, string> = { conciliado: "Conciliado", pendente: "Pendente", ignorado: "Ignorado" };
  let entradas = dec(0);
  let saidas = dec(0);
  const linhas: Celula[][] = movs.map((m) => {
    const v = num(m.valor);
    if (v >= 0) entradas = entradas.plus(v);
    else saidas = saidas.plus(-v);
    const lig = ligacao.get(m.id);
    return [
      m.data,
      nomes.get(m.conta_financeira_id) ?? "",
      m.descricao,
      m.documento_contraparte ? formatarDocumento(m.documento_contraparte) : "",
      v >= 0 ? v : null,
      v < 0 ? -v : null,
      SITUACAO[m.status_conciliacao] ?? m.status_conciliacao,
      m.status_conciliacao === "ignorado" ? `Ignorado: ${m.ignorado_motivo ?? ""}` : (lig?.alvo ?? ""),
      m.status_conciliacao === "ignorado"
        ? [nomeDe(m.ignorador), m.ignorado_em ? formatarDataHora(m.ignorado_em) : null].filter(Boolean).join(" · ")
        : lig
          ? [lig.quem, lig.quando ? formatarDataHora(lig.quando) : null].filter(Boolean).join(" · ")
          : "",
    ];
  });
  const cont = (s: string) => movs.filter((m) => m.status_conciliacao === s).length;
  return [
    {
      titulo: p.conta ? (nomes.get(p.conta) ?? "Conta") : "Todas as contas",
      resumo: [
        { rotulo: "Linhas do extrato", valor: String(movs.length) },
        { rotulo: "Conciliadas", valor: String(cont("conciliado")), tom: "sucesso" },
        { rotulo: "Pendentes", valor: String(cont("pendente")), tom: cont("pendente") ? "alerta" : undefined },
        { rotulo: "Ignoradas", valor: String(cont("ignorado")) },
      ],
      colunas: [
        col("Data", "data", 38, 12),
        col("Conta", "texto", 54, 22),
        col("Descrição no extrato", "texto", "*", 44),
        col("CPF/CNPJ", "texto", null, 20),
        col("Entrada", "moeda", 48, 14),
        col("Saída", "moeda", 48, 14),
        col("Situação", "texto", 42, 13),
        col("Ligado a", "texto", 96, 40),
        col("Quem e quando", "texto", 62, 26),
      ],
      linhas,
      total: ["Total", null, `${movs.length} linha(s)`, null, entradas.toNumber(), saidas.toNumber(), null, null, null],
      vazio: "Nenhuma linha de extrato importada no período.",
    },
  ];
}

// ----------------------------------------------------------------------------
// 5. Transferências entre contas
// ----------------------------------------------------------------------------
async function relatorioTransferencias(supabase: Cliente, empresaId: string, p: ParametrosBanco, contas: ContaInfo[]): Promise<SecaoRelatorio[]> {
  const nomes = new Map(contas.map((c) => [c.id, c.nome]));
  const lista = await buscarTudo((a, b) => {
    let q = supabase
      .from("transferencias")
      .select("id, data, valor, tipo, descricao, conciliacao_id, conta_origem_id, conta_destino_id")
      .eq("empresa_id", empresaId)
      .gte("data", p.inicio)
      .lte("data", p.fim);
    if (p.conta) q = q.or(`conta_origem_id.eq.${p.conta},conta_destino_id.eq.${p.conta}`);
    return q.order("data").order("id").range(a, b);
  });
  let total = dec(0);
  const linhas: Celula[][] = lista.map((t) => {
    total = total.plus(dec(t.valor));
    return [t.data, TIPOS_TRANSF[t.tipo] ?? t.tipo, nomes.get(t.conta_origem_id) ?? "", nomes.get(t.conta_destino_id) ?? "", num(t.valor), t.descricao ?? "", t.conciliacao_id ? "Sim" : "Não"];
  });
  return [
    {
      titulo: p.conta ? `Transferências de/para ${nomes.get(p.conta) ?? "a conta"}` : "Todas as transferências",
      resumo: [
        { rotulo: "Transferências", valor: String(lista.length) },
        { rotulo: "Total transferido", valor: formatarMoeda(total) },
        { rotulo: "Conferidas com o banco", valor: `${lista.filter((t) => t.conciliacao_id).length} de ${lista.length}` },
      ],
      nota: "Transferência não é receita nem despesa: o dinheiro só muda de conta.",
      colunas: [
        col("Data", "data", 44, 12),
        col("Tipo", "texto", 74, 20),
        col("De", "texto", 90, 28),
        col("Para", "texto", 90, 28),
        col("Valor", "moeda", 60, 16),
        col("Descrição", "texto", "*", 40),
        col("Conferida", "texto", 40, 12),
      ],
      linhas,
      total: ["Total", `${lista.length} transferência(s)`, null, null, total.toNumber(), null, null],
      vazio: "Nenhuma transferência no período.",
    },
  ];
}

/** Monta o relatório pedido com o acesso de quem pede. */
export async function montarRelatorioBanco(supabase: Cliente, empresaId: string, p: ParametrosBanco): Promise<RelatorioBanco> {
  const contas = await carregarContas(supabase, empresaId);
  const conta = p.conta ? contas.find((c) => c.id === p.conta) : null;
  if (p.conta && !conta) throw new Error("Conta não encontrada.");
  const def = RELATORIOS_BANCO[p.tipo];
  const secoes =
    p.tipo === "extrato"
      ? await relatorioExtrato(supabase, empresaId, p, contas)
      : p.tipo === "saldos"
        ? await relatorioSaldos(supabase, empresaId, p)
        : p.tipo === "conciliacao"
          ? await relatorioConciliacao(supabase, empresaId, p, contas)
          : p.tipo === "movimentos"
            ? await relatorioMovimentos(supabase, empresaId, p, contas)
            : await relatorioTransferencias(supabase, empresaId, p, contas);
  const quando = def.periodo === "data" ? `posição em ${formatarData(p.fim)}` : `período de ${periodoTexto(p)}`;
  return {
    titulo: def.titulo,
    subtitulo: [conta ? conta.nome : def.conta === "nenhuma" ? null : "todas as contas", quando].filter(Boolean).join(" — "),
    arquivo: [p.tipo, conta?.nome, def.periodo === "data" ? p.fim : `${p.inicio}-a-${p.fim}`].filter(Boolean).join("-"),
    secoes,
  };
}

// ----------------------------------------------------------------------------
// PDF e Excel
// ----------------------------------------------------------------------------
const TOM_PDF = { perigo: COR.vermelho, sucesso: COR.verde, alerta: COR.amarelo } as const;

function celulaPdf(v: Celula, tipo: TipoColuna): TableCell {
  if (v === null || v === "") return { text: tipo === "texto" ? "" : "—", alignment: tipo === "texto" ? "left" : "right", color: COR.cinza };
  if (tipo === "moeda") return moeda(typeof v === "number" ? v : Number(v), true);
  if (tipo === "data") return { text: typeof v === "string" && DATA.test(v) ? formatarData(v) : String(v), noWrap: true };
  if (tipo === "numero") return { text: String(v), alignment: "right" };
  return { text: String(v) };
}

/** Conteúdo do PDF (o cabeçalho com a logo e os dados da empresa vem de montarCabecalho). */
export function pdfRelatorioBanco(r: RelatorioBanco): Content[] {
  const blocos: Content[] = [];
  r.secoes.forEach((s, i) => {
    blocos.push({ text: s.titulo, fontSize: 11, bold: true, color: COR.marrom, margin: [0, i ? 14 : 0, 0, 5], ...(i && r.secoes.length > 2 && s.linhas.length > 25 ? { pageBreak: "before" as const } : {}) });
    if (s.resumo?.length) {
      blocos.push({
        columns: s.resumo.map((x) => ({
          width: "*",
          stack: [
            { text: x.rotulo, style: "nota" },
            { text: x.valor, bold: true, fontSize: 11, color: x.tom ? TOM_PDF[x.tom] : undefined },
          ],
        })),
        columnGap: 8,
        margin: [0, 0, 0, 8],
      });
    }
    if (s.nota) blocos.push({ text: s.nota, style: "nota", margin: [0, 0, 0, 6] });
    if (!s.linhas.length) {
      blocos.push({ text: s.vazio, color: COR.cinza, fontSize: 8.5 });
      return;
    }
    // Só as colunas que cabem na folha em pé
    const visiveis = s.colunas.map((c, j) => ({ c, j })).filter((x) => x.c.pdf !== null);
    const corpo: TableCell[][] = s.linhas.map((l) => visiveis.map(({ c, j }) => celulaPdf(l[j], c.tipo)));
    if (s.total) corpo.push(visiveis.map(({ c, j }, k) => ({ ...(celulaPdf(s.total![j], k === 0 ? "texto" : c.tipo) as object), bold: true }) as TableCell));
    blocos.push(
      tabela(
        visiveis.map(({ c }) => c.titulo),
        corpo,
        visiveis.map(({ c }) => c.pdf as number | "*"),
        {
          fontSize: visiveis.length > 7 ? 6.8 : 7.5,
          esquerda: visiveis.map(({ c }, k) => (c.tipo === "texto" || c.tipo === "data" ? k : -1)).filter((k) => k >= 0),
          destaques: s.total ? [corpo.length] : [],
        },
      ),
    );
  });
  return blocos;
}

/** Uma aba por seção, com o resumo no topo e os filtros do Excel na tabela. */
export function planilhaRelatorioBanco(wb: ExcelJS.Workbook, info: InfoPlanilha, r: RelatorioBanco) {
  const usados = new Set<string>();
  for (const s of r.secoes) {
    let nome = (s.aba ?? s.titulo).replace(/[\\/?*[\]:]/g, " ").slice(0, 28).trim() || "Relatório";
    while (usados.has(nome)) nome = `${nome.slice(0, 25)} ${usados.size + 1}`;
    usados.add(nome);
    const ws = wb.addWorksheet(nome);
    cabecalhoPlanilha(ws, { ...info, titulo: `${info.titulo} — ${s.titulo}` }, s.colunas.map((c) => c.titulo), s.colunas.map((c) => c.excel));
    const linhaCab = ws.rowCount;
    for (const l of s.linhas) {
      ws.addRow(l.map((v, j) => (v === null ? null : s.colunas[j].tipo === "data" && typeof v === "string" && DATA.test(v) ? new Date(`${v}T12:00:00Z`) : v)));
    }
    if (!s.linhas.length) ws.addRow([s.vazio]).font = { italic: true, color: { argb: "FF6B625B" } };
    if (s.total) {
      const t = ws.addRow(s.total.map((v) => v));
      t.font = { bold: true };
    }
    s.colunas.forEach((c, j) => {
      if (c.tipo === "moeda") ws.getColumn(j + 1).numFmt = MOEDA;
      if (c.tipo === "data") ws.getColumn(j + 1).numFmt = "dd/mm/yyyy";
      if (c.tipo === "texto") ws.getColumn(j + 1).alignment = { wrapText: true, vertical: "top" };
    });
    if (s.linhas.length) ws.autoFilter = { from: { row: linhaCab, column: 1 }, to: { row: linhaCab + s.linhas.length, column: s.colunas.length } };
    if (s.resumo?.length || s.nota) {
      ws.addRow([]);
      for (const x of s.resumo ?? []) {
        const rr = ws.addRow([x.rotulo, x.valor]);
        rr.getCell(1).font = { bold: true };
      }
      if (s.nota) ws.addRow([s.nota]).font = { italic: true, size: 9, color: { argb: "FF6B625B" } };
    }
  }
}
