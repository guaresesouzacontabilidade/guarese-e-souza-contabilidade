import "server-only";
import type { ContextoEmpresa } from "@/lib/auth/sessao";
import { somarDias, ultimoDiaDoMes } from "@/lib/competencia";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarCompetencia, formatarData } from "@/lib/formatos";
import { FORMAS_RECEBIMENTO, STATUS_AGENDA, TIPOS_AGENDA } from "@/lib/fisioterapia/rotulos";
import { buscarTudo } from "@/lib/supabase/paginar";
import { col, type Celula, type SecaoRelatorio } from "./secoes";

/**
 * Relatórios da clínica (fisioterapia, pilates, estética...): atendimentos do
 * período, faltas e cancelamentos, pacotes, repasse dos profissionais e
 * recebimentos. Só dados de agenda e financeiros — nada do prontuário.
 */

type Cliente = ContextoEmpresa["supabase"];

export type TipoRelatorioFisio = "atendimentos" | "faltas" | "pacotes" | "repasse" | "recebimentos";

export const RELATORIOS_FISIO: Record<
  TipoRelatorioFisio,
  { titulo: string; descricao: string; profissional: "opcional" | "nenhum"; periodo: "intervalo" | "mes" | "nenhum"; gerente: boolean }
> = {
  atendimentos: {
    titulo: "Atendimentos do período",
    descricao: "Por profissional: agendados, realizados, faltas, cancelados e a taxa de faltas; e a lista dos horários com paciente, serviço e situação.",
    profissional: "opcional",
    periodo: "intervalo",
    gerente: false,
  },
  faltas: {
    titulo: "Faltas e cancelamentos",
    descricao: "Quem faltou ou desmarcou no período, com o profissional, o serviço e o motivo.",
    profissional: "opcional",
    periodo: "intervalo",
    gerente: false,
  },
  pacotes: {
    titulo: "Pacotes ativos",
    descricao: "Sessões contratadas, usadas, agendadas e restantes de cada paciente, validade, valor e quanto falta receber.",
    profissional: "nenhum",
    periodo: "nenhum",
    gerente: false,
  },
  repasse: {
    titulo: "Repasse dos profissionais",
    descricao: "Atendimentos, avaliações e faltas do mês por profissional, o valor dos atendimentos e o repasse de cada um.",
    profissional: "nenhum",
    periodo: "mes",
    gerente: true,
  },
  recebimentos: {
    titulo: "Recebimentos",
    descricao: "O que a recepção recebeu no período, por forma de pagamento, com o que ficou a receber e os estornos.",
    profissional: "nenhum",
    periodo: "intervalo",
    gerente: false,
  },
};

export const ORDEM_RELATORIOS_FISIO: TipoRelatorioFisio[] = ["atendimentos", "faltas", "pacotes", "repasse", "recebimentos"];

export interface ParametrosFisio {
  tipo: TipoRelatorioFisio;
  profissional: string | null;
  inicio: string;
  fim: string;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

export function lerParametrosFisio(sp: Record<string, string | undefined>, hoje: string): ParametrosFisio | { erro: string } {
  const tipo = sp.relatorio as TipoRelatorioFisio;
  if (!RELATORIOS_FISIO[tipo]) return { erro: "Escolha o relatório." };
  const profissional = sp.profissional && UUID.test(sp.profissional) ? sp.profissional : null;
  let fim = sp.fim && DATA.test(sp.fim) ? sp.fim : hoje;
  let inicio = sp.inicio && DATA.test(sp.inicio) ? sp.inicio : `${fim.slice(0, 7)}-01`;
  if (RELATORIOS_FISIO[tipo].periodo === "mes") {
    inicio = `${fim.slice(0, 7)}-01`;
    fim = ultimoDiaDoMes(inicio);
  }
  if (inicio > fim) return { erro: "A data inicial é depois da final." };
  if (somarDias(inicio, 366) < fim) return { erro: "Escolha um período de até 1 ano." };
  return { tipo, profissional, inicio, fim };
}

// A clínica trabalha no horário de Brasília/Tocantins (sem horário de verão)
const desde = (d: string) => `${d}T00:00:00-03:00`;
const ate = (d: string) => `${somarDias(d, 1)}T00:00:00-03:00`;
const dataLocal = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Araguaina" }).format(new Date(iso));
const horaLocal = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Araguaina", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const nomeDe = (x: unknown) => (x as { nome?: string } | null)?.nome ?? null;
const num = (v: unknown) => dec((v as string | number | null) ?? 0).toNumber();
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1).replace(".", ",")}%` : "—");

interface Horario {
  id: string;
  inicio: string;
  tipo: string;
  status: string;
  motivo: string | null;
  nome_avulso: string | null;
  profissional_id: string | null;
  paciente: { nome: string } | null;
  profissional: { nome: string } | null;
  servico: { nome: string } | null;
  pacote: { descricao: string } | null;
}

async function horarios(supabase: Cliente, empresaId: string, p: ParametrosFisio, status?: string[]): Promise<Horario[]> {
  return (await buscarTudo((a, b) => {
    let q = supabase
      .from("fisio_agenda")
      .select(
        "id, inicio, tipo, status, motivo, nome_avulso, profissional_id, paciente:fisio_pacientes!fisio_agenda_empresa_id_paciente_id_fkey(nome), profissional:fisio_profissionais!fisio_agenda_empresa_id_profissional_id_fkey(nome), servico:fisio_servicos!fisio_agenda_servico_fk(nome), pacote:fisio_pacotes!fisio_agenda_empresa_id_pacote_id_fkey(descricao)",
      )
      .eq("empresa_id", empresaId)
      .gte("inicio", desde(p.inicio))
      .lt("inicio", ate(p.fim));
    if (p.profissional) q = q.eq("profissional_id", p.profissional);
    if (status) q = q.in("status", status);
    return q.order("inicio").order("id").range(a, b);
  })) as unknown as Horario[];
}

const quem = (h: Horario) => h.paciente?.nome ?? h.nome_avulso ?? "—";
const servico = (h: Horario) => h.servico?.nome ?? TIPOS_AGENDA[h.tipo] ?? h.tipo;

async function relatorioAtendimentos(supabase: Cliente, empresaId: string, p: ParametrosFisio): Promise<SecaoRelatorio[]> {
  const lista = await horarios(supabase, empresaId, p);
  const porProf = new Map<string, { nome: string; total: number; realizados: number; faltas: number; cancelados: number; abertos: number }>();
  for (const h of lista) {
    const chave = h.profissional_id ?? "sem";
    const r = porProf.get(chave) ?? { nome: h.profissional?.nome ?? "Sem profissional", total: 0, realizados: 0, faltas: 0, cancelados: 0, abertos: 0 };
    r.total++;
    if (h.status === "realizado") r.realizados++;
    else if (h.status === "faltou") r.faltas++;
    else if (h.status === "cancelado") r.cancelados++;
    else r.abertos++;
    porProf.set(chave, r);
  }
  const resumo = [...porProf.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  const t = resumo.reduce((s, r) => ({ total: s.total + r.total, realizados: s.realizados + r.realizados, faltas: s.faltas + r.faltas, cancelados: s.cancelados + r.cancelados, abertos: s.abertos + r.abertos }), {
    total: 0,
    realizados: 0,
    faltas: 0,
    cancelados: 0,
    abertos: 0,
  });
  return [
    {
      titulo: "Resumo por profissional",
      aba: "Resumo",
      resumo: [
        { rotulo: "Horários marcados", valor: String(t.total) },
        { rotulo: "Realizados", valor: String(t.realizados), tom: "sucesso" },
        { rotulo: "Faltas", valor: String(t.faltas), tom: t.faltas ? "perigo" : undefined },
        { rotulo: "Cancelados", valor: String(t.cancelados) },
        { rotulo: "Taxa de faltas", valor: pct(t.faltas, t.realizados + t.faltas), tom: t.faltas ? "alerta" : undefined },
      ],
      nota: "Taxa de faltas = faltas ÷ (realizados + faltas). Em aberto: horários ainda agendados, confirmados ou com o paciente na recepção.",
      colunas: [
        col("Profissional", "texto", "*", 34),
        col("Marcados", "numero", 50, 12),
        col("Realizados", "numero", 54, 12),
        col("Faltas", "numero", 44, 10),
        col("Cancelados", "numero", 54, 12),
        col("Em aberto", "numero", 50, 12),
        col("Taxa de faltas", "texto", 60, 14),
      ],
      linhas: resumo.map((r) => [r.nome, r.total, r.realizados, r.faltas, r.cancelados, r.abertos, pct(r.faltas, r.realizados + r.faltas)]),
      total: ["Total", t.total, t.realizados, t.faltas, t.cancelados, t.abertos, pct(t.faltas, t.realizados + t.faltas)],
      vazio: "Nenhum horário marcado no período.",
    },
    {
      titulo: "Horários do período",
      aba: "Horários",
      colunas: [
        col("Data", "data", 44, 12),
        col("Hora", "texto", 28, 8),
        col("Paciente", "texto", "*", 32),
        col("Profissional", "texto", 90, 26),
        col("Serviço", "texto", 90, 26),
        col("Situação", "texto", 52, 14),
        col("Pacote", "texto", 80, 28),
      ],
      linhas: lista.map((h) => [dataLocal(h.inicio), horaLocal(h.inicio), quem(h), h.profissional?.nome ?? "", servico(h), STATUS_AGENDA[h.status]?.rotulo ?? h.status, h.pacote?.descricao ?? ""]),
      vazio: "Nenhum horário marcado no período.",
    },
  ];
}

async function relatorioFaltas(supabase: Cliente, empresaId: string, p: ParametrosFisio): Promise<SecaoRelatorio[]> {
  const [lista, realizados] = await Promise.all([horarios(supabase, empresaId, p, ["faltou", "cancelado"]), horarios(supabase, empresaId, p, ["realizado"])]);
  const faltas = lista.filter((h) => h.status === "faltou").length;
  // Quem mais faltou
  const porPaciente = new Map<string, number>();
  for (const h of lista) if (h.status === "faltou") porPaciente.set(quem(h), (porPaciente.get(quem(h)) ?? 0) + 1);
  const repetem = [...porPaciente.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
  return [
    {
      titulo: "Faltas e cancelamentos",
      aba: "Faltas e cancelamentos",
      resumo: [
        { rotulo: "Faltas", valor: String(faltas), tom: faltas ? "perigo" : undefined },
        { rotulo: "Cancelamentos", valor: String(lista.length - faltas) },
        { rotulo: "Taxa de faltas", valor: pct(faltas, faltas + realizados.length), tom: faltas ? "alerta" : undefined },
        { rotulo: "Pacientes que faltaram mais de uma vez", valor: String(repetem.length) },
      ],
      colunas: [
        col("Data", "data", 44, 12),
        col("Hora", "texto", 28, 8),
        col("Paciente", "texto", "*", 32),
        col("Profissional", "texto", 86, 26),
        col("Serviço", "texto", 80, 26),
        col("Situação", "texto", 48, 12),
        col("Motivo", "texto", 110, 40),
      ],
      linhas: lista.map((h) => [dataLocal(h.inicio), horaLocal(h.inicio), quem(h), h.profissional?.nome ?? "", servico(h), STATUS_AGENDA[h.status]?.rotulo ?? h.status, h.motivo ?? ""]),
      vazio: "Nenhuma falta ou cancelamento no período.",
    },
    {
      titulo: "Pacientes que faltaram mais de uma vez",
      aba: "Faltas repetidas",
      colunas: [col("Paciente", "texto", "*", 36), col("Faltas", "numero", 60, 10)],
      linhas: repetem.map(([nome, n]) => [nome, n]),
      vazio: "Ninguém faltou mais de uma vez no período.",
    },
  ];
}

async function relatorioPacotes(supabase: Cliente, empresaId: string, hoje: string): Promise<SecaoRelatorio[]> {
  const { data, error } = await supabase.rpc("fisio_pacotes_resumo", { p_empresa_id: empresaId });
  if (error) throw new Error(error.message);
  const ativos = (data ?? []).filter((k) => k.status === "ativo");
  const ids = [...new Set(ativos.map((k) => k.paciente_id))];
  const nomes = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data: pac } = await supabase.from("fisio_pacientes").select("id, nome").in("id", ids.slice(i, i + 200));
    for (const x of pac ?? []) nomes.set(x.id, x.nome);
  }
  let valor = dec(0);
  let recebido = dec(0);
  let restantes = 0;
  const linhas: Celula[][] = ativos
    .map((k) => ({ k, nome: nomes.get(k.paciente_id) ?? "—" }))
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .map(({ k, nome }) => {
      const resta = Math.max(Number(k.sessoes) - Number(k.usadas), 0);
      const falta = Math.max(num(k.valor_total) - num(k.recebido), 0);
      valor = valor.plus(num(k.valor_total));
      recebido = recebido.plus(num(k.recebido));
      restantes += resta;
      const atencao = [
        k.validade && k.validade < hoje ? "validade vencida" : k.validade && k.validade <= somarDias(hoje, 15) ? "vence em até 15 dias" : null,
        resta <= 2 ? (resta === 0 ? "sessões acabaram" : "últimas sessões") : null,
        falta > 0 ? "falta receber" : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return [nome, [k.descricao, k.servico].filter(Boolean).join(" · "), Number(k.sessoes), Number(k.usadas), Number(k.agendadas), resta, k.validade, num(k.valor_total), num(k.recebido), falta, atencao];
    });
  return [
    {
      titulo: "Pacotes ativos",
      aba: "Pacotes ativos",
      resumo: [
        { rotulo: "Pacotes ativos", valor: String(ativos.length) },
        { rotulo: "Sessões restantes", valor: String(restantes) },
        { rotulo: "Valor dos pacotes", valor: formatarMoeda(valor) },
        { rotulo: "Falta receber", valor: formatarMoeda(valor.minus(recebido).lt(0) ? 0 : valor.minus(recebido)), tom: valor.gt(recebido) ? "alerta" : "sucesso" },
      ],
      nota: `Posição em ${formatarData(hoje)}. Usadas: sessões realizadas (e faltas, se a clínica desconta a falta do pacote).`,
      colunas: [
        col("Paciente", "texto", "*", 30),
        col("Pacote", "texto", 80, 30),
        col("Sessões", "numero", 36, 9),
        col("Usadas", "numero", 30, 9),
        col("Agendadas", "numero", null, 10),
        col("Restam", "numero", 30, 9),
        col("Validade", "data", 42, 12),
        col("Valor", "moeda", 44, 14),
        col("Recebido", "moeda", null, 14),
        col("Falta receber", "moeda", 48, 14),
        col("Atenção", "texto", 50, 30),
      ],
      linhas,
      total: ["Total", `${ativos.length} pacote(s)`, null, null, null, restantes, null, valor.toNumber(), recebido.toNumber(), valor.minus(recebido).toNumber(), null],
      vazio: "Nenhum pacote ativo.",
    },
  ];
}

async function relatorioRepasse(supabase: Cliente, empresaId: string, p: ParametrosFisio): Promise<SecaoRelatorio[]> {
  const { data, error } = await supabase.rpc("fisio_repasse", { p_empresa_id: empresaId, p_mes: p.inicio });
  if (error) throw new Error(error.message);
  const lista = data ?? [];
  const valor = lista.reduce((s, l) => s.plus(num(l.valor_sessoes)), dec(0));
  const repasse = lista.reduce((s, l) => s.plus(num(l.repasse)), dec(0));
  return [
    {
      titulo: `Repasse de ${formatarCompetencia(p.inicio, true)}`,
      aba: "Repasse",
      resumo: [
        { rotulo: "Valor dos atendimentos", valor: formatarMoeda(valor) },
        { rotulo: "Total a repassar", valor: formatarMoeda(repasse), tom: "alerta" },
        { rotulo: "Fica para a clínica", valor: formatarMoeda(valor.minus(repasse)), tom: "sucesso" },
      ],
      nota: "Valor de cada atendimento: o do pacote dividido pelo número de sessões; sem pacote, o valor do serviço ou, sem ele, o da sessão avulsa. O pagamento do repasse é lançado no Financeiro como despesa.",
      colunas: [
        col("Profissional", "texto", "*", 34),
        col("Atendimentos", "numero", 60, 13),
        col("Avaliações", "numero", 54, 12),
        col("Faltas", "numero", 40, 10),
        col("Valor dos atendimentos", "moeda", 80, 18),
        col("%", "texto", 36, 8),
        col("Repasse", "moeda", 70, 16),
      ],
      linhas: lista.map((l) => [l.nome, l.sessoes, l.avaliacoes, l.faltas, num(l.valor_sessoes), `${String(l.repasse_percentual).replace(".", ",")}%`, num(l.repasse)]),
      total: [
        "Total",
        lista.reduce((s, l) => s + l.sessoes, 0),
        lista.reduce((s, l) => s + l.avaliacoes, 0),
        lista.reduce((s, l) => s + l.faltas, 0),
        valor.toNumber(),
        null,
        repasse.toNumber(),
      ],
      vazio: "Nenhum profissional cadastrado.",
    },
  ];
}

async function relatorioRecebimentos(supabase: Cliente, empresaId: string, p: ParametrosFisio): Promise<SecaoRelatorio[]> {
  const lista = await buscarTudo((a, b) =>
    supabase
      .from("fisio_recebimentos")
      .select("id, data, descricao, forma, valor, vencimento, cancelado_em, cancelado_motivo, paciente:fisio_pacientes!fisio_recebimentos_empresa_id_paciente_id_fkey(nome)")
      .eq("empresa_id", empresaId)
      .gte("data", p.inicio)
      .lte("data", p.fim)
      .order("data")
      .order("created_at")
      .range(a, b),
  );
  const validos = lista.filter((r) => !r.cancelado_em);
  const recebido = validos.filter((r) => r.forma !== "a_receber").reduce((s, r) => s.plus(num(r.valor)), dec(0));
  const aReceber = validos.filter((r) => r.forma === "a_receber").reduce((s, r) => s.plus(num(r.valor)), dec(0));
  const porForma = new Map<string, { n: number; v: ReturnType<typeof dec> }>();
  for (const r of validos) {
    const x = porForma.get(r.forma) ?? { n: 0, v: dec(0) };
    x.n++;
    x.v = x.v.plus(num(r.valor));
    porForma.set(r.forma, x);
  }
  return [
    {
      titulo: "Recebimentos do período",
      aba: "Recebimentos",
      resumo: [
        { rotulo: "Recebido", valor: formatarMoeda(recebido), tom: "sucesso" },
        { rotulo: "A receber (fiado)", valor: formatarMoeda(aReceber), tom: aReceber.gt(0) ? "alerta" : undefined },
        { rotulo: "Estornados", valor: String(lista.length - validos.length) },
      ],
      colunas: [
        col("Data", "data", 44, 12),
        col("Paciente", "texto", 100, 30),
        col("Descrição", "texto", "*", 36),
        col("Forma", "texto", 66, 18),
        col("Valor", "moeda", 56, 14),
        col("Vencimento", "data", 46, 12),
        col("Situação", "texto", 70, 30),
      ],
      linhas: lista.map((r) => [
        r.data,
        nomeDe(r.paciente) ?? "",
        r.descricao,
        FORMAS_RECEBIMENTO[r.forma] ?? r.forma,
        num(r.valor),
        r.vencimento,
        r.cancelado_em ? `Estornado${r.cancelado_motivo ? `: ${r.cancelado_motivo}` : ""}` : r.forma === "a_receber" ? "A receber" : "Recebido",
      ]),
      total: ["Total", `${validos.length} recebimento(s)`, null, null, recebido.plus(aReceber).toNumber(), null, null],
      vazio: "Nenhum recebimento no período.",
    },
    {
      titulo: "Por forma de pagamento",
      aba: "Por forma",
      colunas: [col("Forma", "texto", "*", 30), col("Quantidade", "numero", 70, 12), col("Valor", "moeda", 90, 16)],
      linhas: [...porForma.entries()].sort((a, b) => b[1].v.comparedTo(a[1].v)).map(([f, x]) => [FORMAS_RECEBIMENTO[f] ?? f, x.n, x.v.toNumber()]),
      vazio: "Nenhum recebimento no período.",
    },
  ];
}

export interface RelatorioFisio {
  titulo: string;
  subtitulo: string;
  arquivo: string;
  secoes: SecaoRelatorio[];
}

export async function montarRelatorioFisio(supabase: Cliente, empresaId: string, p: ParametrosFisio, hoje: string): Promise<RelatorioFisio> {
  const def = RELATORIOS_FISIO[p.tipo];
  let profissional: string | null = null;
  if (p.profissional) {
    const { data } = await supabase.from("fisio_profissionais").select("nome").eq("id", p.profissional).eq("empresa_id", empresaId).maybeSingle();
    if (!data) throw new Error("Profissional não encontrado.");
    profissional = data.nome;
  }
  const secoes =
    p.tipo === "atendimentos"
      ? await relatorioAtendimentos(supabase, empresaId, p)
      : p.tipo === "faltas"
        ? await relatorioFaltas(supabase, empresaId, p)
        : p.tipo === "pacotes"
          ? await relatorioPacotes(supabase, empresaId, hoje)
          : p.tipo === "repasse"
            ? await relatorioRepasse(supabase, empresaId, p)
            : await relatorioRecebimentos(supabase, empresaId, p);
  const quando =
    def.periodo === "nenhum"
      ? `posição em ${formatarData(hoje)}`
      : def.periodo === "mes"
        ? formatarCompetencia(p.inicio, true)
        : p.inicio === p.fim
          ? formatarData(p.inicio)
          : `${formatarData(p.inicio)} a ${formatarData(p.fim)}`;
  return {
    titulo: def.titulo,
    subtitulo: [profissional, quando].filter(Boolean).join(" — "),
    arquivo: [p.tipo, profissional, def.periodo === "nenhum" ? hoje : def.periodo === "mes" ? p.inicio.slice(0, 7) : `${p.inicio}-a-${p.fim}`].filter(Boolean).join("-"),
    secoes,
  };
}
