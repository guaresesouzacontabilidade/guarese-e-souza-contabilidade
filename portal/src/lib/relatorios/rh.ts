import "server-only";
import type { ContextoEmpresa } from "@/lib/auth/sessao";
import { somarDias } from "@/lib/competencia";
import { formatarData, formatarDataHora } from "@/lib/formatos";
import { DIAS_CURTOS } from "@/lib/escalas/tipos";
import { MODELO_POR_CHAVE } from "@/lib/escalas/modelos";
import { PERIODICIDADE, STATUS, type Periodicidade, type StatusTarefa } from "@/lib/rh/rotulos";
import { buscarTudo } from "@/lib/supabase/paginar";
import { col, type Celula, type SecaoRelatorio } from "./secoes";

/**
 * Relatórios da equipe (Gestão de RH): o cadastro dos funcionários e as
 * tarefas do período (no prazo, com atraso e em aberto, por funcionário).
 * Funcionários: quem cuida do cadastro (RH ou escalas). Tarefas: só o
 * responsável pelo RH (rh.gerenciar).
 */

type Cliente = ContextoEmpresa["supabase"];

export type TipoRelatorioRh = "funcionarios" | "tarefas";
export const RELATORIOS_RH: Record<TipoRelatorioRh, { titulo: string; descricao: string; periodo: "intervalo" | "nenhum"; selecao: "opcional" | "nenhuma"; gestor: boolean }> = {
  funcionarios: {
    titulo: "Funcionários",
    descricao: "O cadastro da equipe: cargo, setor, modalidade, jornada semanal, restrições da escala e quem tem acesso ao portal, com o total por cargo.",
    periodo: "nenhum",
    selecao: "nenhuma",
    gestor: false,
  },
  tarefas: {
    titulo: "Tarefas da equipe",
    descricao: "As tarefas com prazo no período: concluídas no prazo, com atraso e em aberto, o resumo por funcionário e a lista de cada uma.",
    periodo: "intervalo",
    selecao: "opcional",
    gestor: true,
  },
};
export const ORDEM_RELATORIOS_RH: TipoRelatorioRh[] = ["funcionarios", "tarefas"];

export interface ParametrosRh {
  tipo: TipoRelatorioRh;
  funcionario: string | null;
  inicio: string;
  fim: string;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

export function lerParametrosRh(sp: Record<string, string | undefined>, hoje: string): ParametrosRh | { erro: string } {
  const tipo = sp.relatorio as TipoRelatorioRh;
  if (!RELATORIOS_RH[tipo]) return { erro: "Escolha o relatório." };
  const fim = sp.fim && DATA.test(sp.fim) ? sp.fim : hoje;
  const inicio = sp.inicio && DATA.test(sp.inicio) ? sp.inicio : `${fim.slice(0, 7)}-01`;
  if (inicio > fim) return { erro: "A data inicial é depois da final." };
  if (somarDias(inicio, 366) < fim) return { erro: "Escolha um período de até 1 ano." };
  const funcionario = tipo === "tarefas" && sp.funcionario && UUID.test(sp.funcionario) ? sp.funcionario : null;
  return { tipo, funcionario, inicio, fim };
}

const horas = (n: number) => Math.round(n * 100) / 100;

async function relatorioFuncionarios(supabase: Cliente, empresaId: string): Promise<SecaoRelatorio[]> {
  const { data, error } = await supabase
    .from("escala_funcionarios")
    .select("nome, cargo, setor, jornada_semanal, modalidade, nao_trabalha, domingo_quinzenal, menor_idade, preferencias, ativo, usuario_id, cargo_ref:rh_cargos(nome)")
    .eq("empresa_id", empresaId)
    .order("ativo", { ascending: false })
    .order("nome")
    .limit(2000);
  if (error) throw error;
  const lista = (data ?? []).map((f) => {
    const cargo = (f.cargo_ref as unknown as { nome: string } | null)?.nome ?? f.cargo ?? "";
    const restricoes = [
      f.nao_trabalha?.length ? `Não trabalha: ${(f.nao_trabalha as number[]).map((d) => DIAS_CURTOS[d]).join(", ")}` : "",
      f.domingo_quinzenal ? "Domingo quinzenal" : "",
      f.menor_idade ? "Menor de idade" : "",
    ].filter(Boolean);
    return {
      nome: f.nome,
      cargo,
      setor: f.setor ?? "",
      jornada: Number(f.jornada_semanal ?? 0),
      modalidade: f.modalidade && f.modalidade in MODELO_POR_CHAVE ? MODELO_POR_CHAVE[f.modalidade as keyof typeof MODELO_POR_CHAVE].nome : "",
      ativo: f.ativo,
      acesso: Boolean(f.usuario_id),
      restricoes: restricoes.join(" · "),
      preferencias: f.preferencias ?? "",
    };
  });
  const ativos = lista.filter((f) => f.ativo);
  const cargos = [...new Set(ativos.map((f) => f.cargo || "Sem cargo"))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return [
    {
      titulo: "Equipe",
      aba: "Funcionários",
      resumo: [
        { rotulo: "Ativos", valor: String(ativos.length), tom: "sucesso" },
        { rotulo: "Inativos", valor: String(lista.length - ativos.length) },
        { rotulo: "Horas por semana (ativos)", valor: `${horas(ativos.reduce((s, f) => s + f.jornada, 0)).toLocaleString("pt-BR")} h` },
        { rotulo: "Com acesso ao portal", valor: String(ativos.filter((f) => f.acesso).length) },
      ],
      nota: "Jornada: horas por semana do cadastro. No Excel: as restrições da escala e as preferências de cada pessoa.",
      colunas: [
        col("Nome", "texto", "*", 32),
        col("Cargo", "texto", 96, 24),
        col("Setor", "texto", 70, 18),
        col("Modalidade", "texto", 70, 18),
        col("Horas/sem.", "numero", 52, 12),
        col("Situação", "texto", 44, 10),
        col("Acesso ao portal", "texto", null, 14),
        col("Restrições da escala", "texto", null, 40),
        col("Preferências", "texto", null, 40),
      ],
      linhas: lista.map((f) => [f.nome, f.cargo, f.setor, f.modalidade, horas(f.jornada), f.ativo ? "Ativo" : "Inativo", f.acesso ? "Sim" : "Não", f.restricoes, f.preferencias]),
      vazio: "Nenhum funcionário cadastrado.",
    },
    ...(cargos.length > 1
      ? [
          {
            titulo: "Por cargo (ativos)",
            aba: "Por cargo",
            colunas: [col("Cargo", "texto", "*", 30), col("Pessoas", "numero", 60, 10), col("Horas por semana", "numero", 90, 16)],
            linhas: cargos.map((c): Celula[] => {
              const l = ativos.filter((f) => (f.cargo || "Sem cargo") === c);
              return [c, l.length, horas(l.reduce((s, f) => s + f.jornada, 0))];
            }),
            total: ["Total", ativos.length, horas(ativos.reduce((s, f) => s + f.jornada, 0))],
            vazio: "",
          } satisfies SecaoRelatorio,
        ]
      : []),
  ];
}

interface Tarefa {
  titulo: string;
  periodicidade: Periodicidade;
  prazo: string;
  status: StatusTarefa;
  concluidaEm: string | null;
  automatica: boolean;
  responsavelId: string | null;
  responsavel: string;
  area: string;
  observacao: string;
}

type Situacao = "no_prazo" | "com_atraso" | "atrasada" | "aberta";
const situacao = (t: Tarefa, agora: string): Situacao =>
  t.concluidaEm ? (t.concluidaEm <= t.prazo ? "no_prazo" : "com_atraso") : t.prazo < agora ? "atrasada" : "aberta";
const ROTULO_SITUACAO: Record<Situacao, string> = { no_prazo: "Concluída no prazo", com_atraso: "Concluída com atraso", atrasada: "Atrasada", aberta: "" };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

async function relatorioTarefas(supabase: Cliente, empresaId: string, p: ParametrosRh): Promise<SecaoRelatorio[]> {
  const linhas = await buscarTudo((a, b) => {
    let q = supabase
      .from("rh_tarefas")
      .select("titulo, periodicidade, prazo, status, concluida_em, origem_conclusao, responsavel_id, area, observacao, responsavel:escala_funcionarios(nome)")
      .eq("empresa_id", empresaId)
      .gte("prazo", `${p.inicio}T00:00:00-03:00`)
      .lt("prazo", `${somarDias(p.fim, 1)}T00:00:00-03:00`)
      .order("prazo")
      .order("id")
      .range(a, b);
    if (p.funcionario) q = q.eq("responsavel_id", p.funcionario);
    return q;
  });
  const agora = new Date().toISOString();
  const tarefas: Tarefa[] = linhas.map((t) => ({
    titulo: t.titulo,
    periodicidade: t.periodicidade as Periodicidade,
    prazo: new Date(t.prazo).toISOString(),
    status: t.status as StatusTarefa,
    concluidaEm: t.concluida_em ? new Date(t.concluida_em).toISOString() : null,
    automatica: t.origem_conclusao === "automatica",
    responsavelId: t.responsavel_id,
    responsavel: (t.responsavel as unknown as { nome: string } | null)?.nome ?? "Sem responsável",
    area: t.area ?? "",
    observacao: t.observacao ?? "",
  }));
  const conta = (l: Tarefa[], s: Situacao) => l.filter((t) => situacao(t, agora) === s).length;
  // % no prazo: das que já venceram ou foram concluídas, quantas foram concluídas até o prazo
  const pctPrazo = (l: Tarefa[]) => pct(conta(l, "no_prazo"), l.filter((t) => situacao(t, agora) !== "aberta").length);
  const pessoas = [...new Set(tarefas.map((t) => t.responsavel))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  const secoes: SecaoRelatorio[] = [
    {
      titulo: "Resumo",
      aba: "Resumo",
      resumo: [
        { rotulo: "Tarefas no período", valor: String(tarefas.length) },
        { rotulo: "Concluídas no prazo", valor: String(conta(tarefas, "no_prazo")), tom: "sucesso" },
        { rotulo: "Concluídas com atraso", valor: String(conta(tarefas, "com_atraso")), tom: conta(tarefas, "com_atraso") ? "alerta" : undefined },
        { rotulo: "Atrasadas em aberto", valor: String(conta(tarefas, "atrasada")), tom: conta(tarefas, "atrasada") ? "perigo" : undefined },
      ],
      nota: "Pela data do prazo. % no prazo: das tarefas que já venceram ou foram concluídas, quantas foram concluídas até o prazo.",
      colunas: [
        col("Funcionário", "texto", "*", 30),
        col("Tarefas", "numero", 44, 10),
        col("No prazo", "numero", 48, 11),
        col("Com atraso", "numero", 52, 12),
        col("Atrasadas", "numero", 50, 11),
        col("A vencer", "numero", 46, 10),
        col("% no prazo", "texto", 52, 12),
      ],
      linhas: pessoas.map((n) => {
        const l = tarefas.filter((t) => t.responsavel === n);
        return [n, l.length, conta(l, "no_prazo"), conta(l, "com_atraso"), conta(l, "atrasada"), conta(l, "aberta"), pctPrazo(l)];
      }),
      total: ["Total", tarefas.length, conta(tarefas, "no_prazo"), conta(tarefas, "com_atraso"), conta(tarefas, "atrasada"), conta(tarefas, "aberta"), pctPrazo(tarefas)],
      vazio: "Nenhuma tarefa com prazo no período.",
    },
    {
      titulo: "Tarefas do período",
      aba: "Tarefas",
      colunas: [
        col("Prazo", "texto", 66, 17),
        col("Tarefa", "texto", "*", 36),
        col("Responsável", "texto", 90, 26),
        col("Periodicidade", "texto", 54, 13),
        col("Situação", "texto", 84, 22),
        col("Concluída em", "texto", null, 17),
        col("Como foi concluída", "texto", null, 16),
        col("Área", "texto", null, 20),
        col("Observação", "texto", null, 40),
      ],
      linhas: tarefas.map((t) => {
        const s = situacao(t, agora);
        return [
          formatarDataHora(t.prazo),
          t.titulo,
          t.responsavel,
          PERIODICIDADE[t.periodicidade]?.rotulo ?? t.periodicidade,
          ROTULO_SITUACAO[s] || STATUS[t.status]?.rotulo || t.status,
          t.concluidaEm ? formatarDataHora(t.concluidaEm) : "",
          t.concluidaEm ? (t.automatica ? "Automática" : "Manual") : "",
          t.area,
          t.observacao,
        ];
      }),
      vazio: "Nenhuma tarefa com prazo no período.",
    },
  ];
  return secoes;
}

export interface RelatorioRh {
  titulo: string;
  subtitulo: string;
  arquivo: string;
  secoes: SecaoRelatorio[];
}

/** nomeFuncionario: o nome de quem foi escolhido no filtro (para o subtítulo). */
export async function montarRelatorioRh(supabase: Cliente, empresaId: string, p: ParametrosRh, hoje: string, nomeFuncionario: string | null): Promise<RelatorioRh> {
  const def = RELATORIOS_RH[p.tipo];
  if (p.tipo === "funcionarios") {
    return { titulo: def.titulo, subtitulo: `Posição em ${formatarData(hoje)}`, arquivo: `funcionarios-${hoje}`, secoes: await relatorioFuncionarios(supabase, empresaId) };
  }
  const periodo = p.inicio === p.fim ? formatarData(p.inicio) : `${formatarData(p.inicio)} a ${formatarData(p.fim)}`;
  return {
    titulo: def.titulo,
    subtitulo: [nomeFuncionario, `Prazo de ${periodo}`].filter(Boolean).join(" — "),
    arquivo: ["tarefas", nomeFuncionario, `${p.inicio}-a-${p.fim}`].filter(Boolean).join("-"),
    secoes: await relatorioTarefas(supabase, empresaId, p),
  };
}
