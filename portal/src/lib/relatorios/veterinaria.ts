import "server-only";
import type { ContextoEmpresa } from "@/lib/auth/sessao";
import { somarDias } from "@/lib/competencia";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData, formatarDataHora } from "@/lib/formatos";
import { ESPECIES, FORMAS_PAGAMENTO_CLINICA, STATUS_ATENDIMENTO, STATUS_CONTA, TIPOS_ATENDIMENTO } from "@/lib/veterinaria/rotulos";
import { buscarTudo } from "@/lib/supabase/paginar";
import { col, type Celula, type SecaoRelatorio } from "./secoes";

/**
 * Relatórios da clínica veterinária: atendimentos do período (por tipo e por
 * veterinário, sem os dados clínicos do prontuário) e as contas (cobrado,
 * recebido, falta receber e recebimentos por forma). Para a recepção e o
 * responsável (gestao.vender).
 */

type Cliente = ContextoEmpresa["supabase"];

export type TipoRelatorioVet = "atendimentos" | "contas";
export const RELATORIOS_VET: Record<TipoRelatorioVet, { titulo: string; descricao: string; selecao: "opcional" | "nenhuma" }> = {
  atendimentos: {
    titulo: "Atendimentos",
    descricao: "Os atendimentos do período com o animal, o tutor, o veterinário, o tipo e a situação, com o total por tipo e por veterinário. Não traz os dados do prontuário.",
    selecao: "opcional",
  },
  contas: {
    titulo: "Contas da clínica",
    descricao: "As contas abertas no período: total cobrado, desconto, pago e o que falta receber de cada uma, e os recebimentos do período por forma de pagamento.",
    selecao: "nenhuma",
  },
};
export const ORDEM_RELATORIOS_VET: TipoRelatorioVet[] = ["atendimentos", "contas"];

export interface ParametrosVet {
  tipo: TipoRelatorioVet;
  veterinario: string | null;
  inicio: string;
  fim: string;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

export function lerParametrosVet(sp: Record<string, string | undefined>, hoje: string): ParametrosVet | { erro: string } {
  const tipo = sp.relatorio as TipoRelatorioVet;
  if (!RELATORIOS_VET[tipo]) return { erro: "Escolha o relatório." };
  const fim = sp.fim && DATA.test(sp.fim) ? sp.fim : hoje;
  const inicio = sp.inicio && DATA.test(sp.inicio) ? sp.inicio : `${fim.slice(0, 7)}-01`;
  if (inicio > fim) return { erro: "A data inicial é depois da final." };
  if (somarDias(inicio, 366) < fim) return { erro: "Escolha um período de até 1 ano." };
  const veterinario = tipo === "atendimentos" && sp.veterinario && UUID.test(sp.veterinario) ? sp.veterinario : null;
  return { tipo, veterinario, inicio, fim };
}

// A clínica usa o fuso do escritório (hojeClinica)
const intervalo = (p: ParametrosVet) => ({ de: `${p.inicio}T00:00:00-03:00`, ate: `${somarDias(p.fim, 1)}T00:00:00-03:00` });
const nome = (v: unknown) => (v as { nome: string } | null)?.nome ?? "";

async function relatorioAtendimentos(supabase: Cliente, empresaId: string, p: ParametrosVet): Promise<SecaoRelatorio[]> {
  const { de, ate } = intervalo(p);
  const linhas = await buscarTudo((a, b) => {
    let q = supabase
      .from("vet_atendimentos")
      .select("numero, data_hora, tipo, status, retorno_em, paciente_id, paciente:vet_pacientes(nome, especie), tutor:vet_tutores(nome), veterinario:vet_veterinarios(nome)")
      .eq("empresa_id", empresaId)
      .gte("data_hora", de)
      .lt("data_hora", ate)
      .order("data_hora")
      .order("numero")
      .range(a, b);
    if (p.veterinario) q = q.eq("veterinario_id", p.veterinario);
    return q;
  });
  const lista = linhas.map((x) => {
    const pac = x.paciente as unknown as { nome: string; especie: string } | null;
    return {
      quando: x.data_hora,
      numero: Number(x.numero),
      animal: pac ? `${pac.nome}${pac.especie ? ` (${ESPECIES[pac.especie] ?? pac.especie})` : ""}` : "",
      pacienteId: x.paciente_id,
      tutor: nome(x.tutor),
      veterinario: nome(x.veterinario) || "—",
      tipo: x.tipo,
      status: x.status,
      retorno: x.retorno_em,
    };
  });
  const validos = lista.filter((x) => x.status !== "cancelado");
  const tipos = Object.keys(TIPOS_ATENDIMENTO).filter((t) => validos.some((x) => x.tipo === t));
  const vets = [...new Set(validos.map((x) => x.veterinario))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const conta = (s: string) => lista.filter((x) => x.status === s).length;
  const secoes: SecaoRelatorio[] = [
    {
      titulo: "Resumo",
      aba: "Resumo",
      resumo: [
        { rotulo: "Atendimentos", valor: String(validos.length) },
        { rotulo: "Finalizados", valor: String(conta("finalizado")), tom: "sucesso" },
        { rotulo: "Em atendimento", valor: String(conta("aberto")), tom: conta("aberto") ? "alerta" : undefined },
        { rotulo: "Animais atendidos", valor: String(new Set(validos.map((x) => x.pacienteId)).size) },
      ],
      nota: `Cancelados: ${conta("cancelado")} (fora dos totais). Retornos marcados: ${validos.filter((x) => x.retorno).length}.`,
      colunas: [col("Tipo de atendimento", "texto", "*", 26), col("Atendimentos", "numero", 70, 14), col("Finalizados", "numero", 70, 14)],
      linhas: tipos.map((t) => {
        const l = validos.filter((x) => x.tipo === t);
        return [TIPOS_ATENDIMENTO[t], l.length, l.filter((x) => x.status === "finalizado").length];
      }),
      total: ["Total", validos.length, conta("finalizado")],
      vazio: "Nenhum atendimento no período.",
    },
  ];
  if (!p.veterinario && vets.length > 1) {
    secoes.push({
      titulo: "Por veterinário",
      aba: "Por veterinário",
      colunas: [col("Veterinário", "texto", "*", 30), col("Atendimentos", "numero", 70, 14), col("Finalizados", "numero", 70, 14)],
      linhas: vets.map((v) => {
        const l = validos.filter((x) => x.veterinario === v);
        return [v, l.length, l.filter((x) => x.status === "finalizado").length];
      }),
      vazio: "",
    });
  }
  secoes.push({
    titulo: "Atendimentos do período",
    aba: "Atendimentos",
    colunas: [
      col("Data e hora", "texto", 62, 17),
      col("Nº", "numero", 26, 8),
      col("Animal", "texto", "*", 26),
      col("Tutor", "texto", 86, 28),
      col("Veterinário", "texto", 72, 24),
      col("Tipo", "texto", 54, 14),
      col("Situação", "texto", 56, 14),
      col("Retorno", "data", null, 12),
    ],
    linhas: lista.map((x): Celula[] => [
      formatarDataHora(x.quando),
      x.numero,
      x.animal,
      x.tutor,
      x.veterinario,
      TIPOS_ATENDIMENTO[x.tipo] ?? x.tipo,
      STATUS_ATENDIMENTO[x.status]?.rotulo ?? x.status,
      x.retorno ?? "",
    ]),
    vazio: "Nenhum atendimento no período.",
  });
  return secoes;
}

async function relatorioContas(supabase: Cliente, empresaId: string, p: ParametrosVet): Promise<SecaoRelatorio[]> {
  const { de, ate } = intervalo(p);
  const [contas, itens, pagosConta, pagosPeriodo] = await Promise.all([
    buscarTudo((a, b) =>
      supabase
        .from("vet_contas")
        .select("id, numero, status, desconto, created_at, tutor:vet_tutores(nome), paciente:vet_pacientes(nome)")
        .eq("empresa_id", empresaId)
        .gte("created_at", de)
        .lt("created_at", ate)
        .order("created_at")
        .order("numero")
        .range(a, b),
    ),
    buscarTudo((a, b) =>
      supabase
        .from("vet_conta_itens")
        .select("conta_id, total, conta:vet_contas!inner(created_at)")
        .eq("empresa_id", empresaId)
        .is("cancelado_em", null)
        .gte("conta.created_at", de)
        .lt("conta.created_at", ate)
        .order("id")
        .range(a, b),
    ),
    buscarTudo((a, b) =>
      supabase
        .from("vet_pagamentos")
        .select("conta_id, valor, conta:vet_contas!inner(created_at)")
        .eq("empresa_id", empresaId)
        .is("cancelado_em", null)
        .gte("conta.created_at", de)
        .lt("conta.created_at", ate)
        .order("id")
        .range(a, b),
    ),
    buscarTudo((a, b) =>
      supabase
        .from("vet_pagamentos")
        .select("forma, valor")
        .eq("empresa_id", empresaId)
        .is("cancelado_em", null)
        .gte("data", p.inicio)
        .lte("data", p.fim)
        .order("id")
        .range(a, b),
    ),
  ]);
  const bruto = new Map<string, number>();
  for (const i of itens) bruto.set(i.conta_id, (bruto.get(i.conta_id) ?? 0) + Number(i.total));
  const pago = new Map<string, number>();
  for (const x of pagosConta) pago.set(x.conta_id, (pago.get(x.conta_id) ?? 0) + Number(x.valor));
  const lista = contas.map((c) => {
    const desconto = Number(c.desconto ?? 0);
    const total = Math.max(0, (bruto.get(c.id) ?? 0) - desconto);
    const pg = pago.get(c.id) ?? 0;
    return {
      numero: Number(c.numero),
      data: c.created_at,
      tutor: nome(c.tutor),
      animal: nome(c.paciente),
      status: c.status,
      desconto,
      total,
      pago: pg,
      falta: c.status === "aberta" ? Math.max(0, total - pg) : 0,
    };
  });
  const validas = lista.filter((c) => c.status !== "cancelada");
  const soma = (l: typeof lista, f: (c: (typeof lista)[number]) => number) => Math.round(l.reduce((s, c) => s + f(c), 0) * 100) / 100;
  const formas = Object.keys(FORMAS_PAGAMENTO_CLINICA).filter((f) => pagosPeriodo.some((x) => x.forma === f));
  const totalRecebido = pagosPeriodo.reduce((s, x) => s + Number(x.valor), 0);
  return [
    {
      titulo: "Contas do período",
      aba: "Contas",
      resumo: [
        { rotulo: `Contas (${validas.length})`, valor: formatarMoeda(soma(validas, (c) => c.total)) },
        { rotulo: "Pago", valor: formatarMoeda(soma(validas, (c) => c.pago)), tom: "sucesso" },
        { rotulo: "Falta receber", valor: formatarMoeda(soma(validas, (c) => c.falta)), tom: soma(validas, (c) => c.falta) ? "alerta" : undefined },
        { rotulo: "Descontos", valor: formatarMoeda(soma(validas, (c) => c.desconto)) },
      ],
      nota: "Contas abertas no período (pela data de abertura), com os pagamentos já registrados. As canceladas aparecem na lista, fora dos totais. A receber (fiado) conta como pago aqui e vai para o contas a receber.",
      colunas: [
        col("Nº", "numero", 26, 8),
        col("Data", "texto", 62, 17),
        col("Tutor", "texto", "*", 28),
        col("Animal", "texto", 66, 20),
        col("Situação", "texto", 50, 12),
        col("Desconto", "moeda", null, 13),
        col("Total", "moeda", 56, 14),
        col("Pago", "moeda", 56, 14),
        col("Falta", "moeda", 54, 14),
      ],
      linhas: lista.map((c): Celula[] => [
        c.numero,
        formatarDataHora(c.data),
        c.tutor,
        c.animal,
        STATUS_CONTA[c.status]?.rotulo ?? c.status,
        c.desconto || null,
        c.total,
        c.pago,
        c.status === "aberta" ? c.falta : null,
      ]),
      total: ["Total", `${validas.length} conta(s)`, null, null, null, soma(validas, (c) => c.desconto), soma(validas, (c) => c.total), soma(validas, (c) => c.pago), soma(validas, (c) => c.falta)],
      vazio: "Nenhuma conta aberta no período.",
    },
    {
      titulo: "Recebimentos do período por forma de pagamento",
      aba: "Por forma",
      nota: "Pela data do pagamento, de contas de qualquer data. O dinheiro entra no caixa aberto de quem recebeu; A receber (fiado) é o que ficou para depois.",
      colunas: [col("Forma", "texto", "*", 24), col("Pagamentos", "numero", 70, 12), col("Valor", "moeda", 90, 16)],
      linhas: formas.map((f) => {
        const l = pagosPeriodo.filter((x) => x.forma === f);
        return [FORMAS_PAGAMENTO_CLINICA[f], l.length, Math.round(l.reduce((s, x) => s + Number(x.valor), 0) * 100) / 100];
      }),
      total: ["Total", pagosPeriodo.length, Math.round(totalRecebido * 100) / 100],
      vazio: "Nenhum pagamento no período.",
    },
  ];
}

export interface RelatorioVet {
  titulo: string;
  subtitulo: string;
  arquivo: string;
  secoes: SecaoRelatorio[];
}

export async function montarRelatorioVet(supabase: Cliente, empresaId: string, p: ParametrosVet, nomeVeterinario: string | null): Promise<RelatorioVet> {
  const def = RELATORIOS_VET[p.tipo];
  const periodo = p.inicio === p.fim ? formatarData(p.inicio) : `${formatarData(p.inicio)} a ${formatarData(p.fim)}`;
  return {
    titulo: def.titulo,
    subtitulo: [nomeVeterinario, periodo].filter(Boolean).join(" — "),
    arquivo: [p.tipo === "atendimentos" ? "atendimentos" : "contas-clinica", nomeVeterinario, `${p.inicio}-a-${p.fim}`].filter(Boolean).join("-"),
    secoes: p.tipo === "atendimentos" ? await relatorioAtendimentos(supabase, empresaId, p) : await relatorioContas(supabase, empresaId, p),
  };
}
