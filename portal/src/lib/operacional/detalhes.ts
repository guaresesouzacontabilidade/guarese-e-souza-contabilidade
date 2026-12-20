"use server";

import { exigirSessao } from "@/lib/auth/sessao";
import { lerCompetencia, somarMeses, ultimoDiaDoMes } from "@/lib/competencia";
import { formatarData, formatarDataHora } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";
import { falha, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";
import { revalidatePath } from "next/cache";
import type { ChaveEtapa } from "./mapa";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ETAPAS: ChaveEtapa[] = ["documentos", "notas", "extrato", "impostos", "obrigacoes", "fechamento"];

export interface ItemDetalhe {
  id: string;
  titulo: string;
  detalhe: string | null;
  href?: string;
  tom?: "perigo" | "alerta" | "ok";
  /** Item do checklist que a equipe pode dar como recebido */
  itemChecklist?: string;
}

export interface DetalhesEtapa {
  faltam: ItemDetalhe[];
  feitos: ItemDetalhe[];
  rotuloFeitos: string;
  historico: { quando: string; texto: string }[];
}

/**
 * Detalhes de uma etapa do mapa para o painel lateral: o que falta, o que já
 * chegou ou foi feito e o histórico (marcações, cobranças e conferências). Só
 * a equipe, e só das empresas que ela atende (o banco confere).
 */
export async function detalhesEtapa(empresaId: string, competencia: string, etapa: ChaveEtapa): Promise<ResultadoAcao<DetalhesEtapa>> {
  const s = await exigirSessao();
  if (s.perfil.tipo === "cliente") return falha("Só a equipe do escritório.");
  const comp = lerCompetencia(competencia);
  if (!UUID.test(empresaId) || !comp || !ETAPAS.includes(etapa)) return falha("Dados inválidos.");
  const db = s.supabase;
  const fim = ultimoDiaDoMes(comp);
  const base = `/e/${empresaId}`;
  const r: DetalhesEtapa = { faltam: [], feitos: [], rotuloFeitos: "Já feito", historico: [] };

  if (etapa === "documentos") {
    const [{ data: itens }, { data: docs }] = await Promise.all([
      db.from("checklist_itens").select("id, titulo, status, prazo").eq("empresa_id", empresaId).eq("competencia", comp).order("prazo"),
      db
        .from("documentos")
        .select("id, titulo, nome_original, status, enviado_em")
        .eq("empresa_id", empresaId)
        .eq("competencia", comp)
        .eq("direcao", "cliente")
        .is("excluido_em", null)
        .order("enviado_em", { ascending: false })
        .limit(8),
    ]);
    const hoje = new Date().toISOString().slice(0, 10);
    for (const i of itens ?? []) {
      if (i.status === "pendente" || i.status === "correcao")
        r.faltam.push({
          id: i.id,
          titulo: i.titulo,
          detalhe: `${i.status === "correcao" ? "correção pedida" : "a enviar"}${i.prazo ? ` · prazo ${formatarData(i.prazo)}` : ""}`,
          tom: i.prazo && i.prazo < hoje ? "perigo" : i.status === "correcao" ? "alerta" : undefined,
          itemChecklist: i.id,
        });
    }
    r.rotuloFeitos = "Documentos que chegaram";
    r.feitos = (docs ?? []).map((d) => ({
      id: d.id,
      titulo: d.titulo ?? d.nome_original,
      detalhe: `${d.enviado_em ? formatarDataHora(d.enviado_em) : "envio em andamento"} · ${d.status === "aprovado" ? "conferido" : d.status === "rejeitado" ? "recusado" : "a conferir"}`,
      href: `${base}/documentos/${d.id}`,
      tom: d.status === "aprovado" ? "ok" : undefined,
    }));
  } else if (etapa === "impostos") {
    const { data: guias } = await db
      .from("documentos")
      .select("id, titulo, nome_original, vencimento, valor, pagamento:guia_pagamentos!guia_pagamentos_guia_fk(pago_em)")
      .eq("empresa_id", empresaId)
      .eq("categoria_codigo", "esc_guia")
      .eq("competencia", comp)
      .is("excluido_em", null)
      .order("vencimento");
    r.rotuloFeitos = "Guias pagas";
    for (const g of guias ?? []) {
      const pg = Array.isArray(g.pagamento) ? g.pagamento[0] : g.pagamento;
      const item = {
        id: g.id,
        titulo: g.titulo ?? g.nome_original,
        detalhe: `vence ${formatarData(g.vencimento)}${g.valor != null ? ` · ${formatarMoeda(Number(g.valor))}` : ""}${pg ? ` · pago em ${formatarData((pg as { pago_em: string }).pago_em)}` : ""}`,
        href: `${base}/documentos/${g.id}`,
      };
      if (pg) r.feitos.push({ ...item, tom: "ok" });
      else r.faltam.push({ ...item, tom: g.vencimento && g.vencimento < new Date().toISOString().slice(0, 10) ? "perigo" : undefined });
    }
  }
  if (etapa === "fechamento") {
    const { data: c } = await db.from("competencias").select("status, updated_at").eq("empresa_id", empresaId).eq("competencia", comp).maybeSingle();
    const st = c?.status ?? "aberta";
    const item = { id: "competencia", titulo: st === "fechada" ? "Mês fechado" : st === "em_fechamento" ? "Fechamento em andamento" : "Mês ainda aberto", detalhe: c?.updated_at ? `atualizado em ${formatarDataHora(c.updated_at)}` : null, href: `/escritorio/fechamentos` };
    if (st === "fechada") r.feitos.push({ ...item, tom: "ok" });
    else r.faltam.push(item);
  }
  if (etapa === "obrigacoes" || etapa === "fechamento") {
    const { data: tarefas } = await db
      .from("tarefas")
      .select("id, etapa, status, prazo_interno, concluida_em, obrigacao:obrigacoes(nome), responsavel:perfis!tarefas_responsavel_id_fkey(nome)")
      .eq("empresa_id", empresaId)
      .eq("competencia", comp)
      .order("prazo_interno");
    r.rotuloFeitos = "Concluídas";
    const hoje = new Date().toISOString().slice(0, 10);
    for (const t of tarefas ?? []) {
      const nome = (t.obrigacao as unknown as { nome: string } | null)?.nome ?? "Obrigação";
      const resp = (t.responsavel as unknown as { nome: string } | null)?.nome;
      const item = { id: t.id, titulo: `${nome} (${t.etapa})`, detalhe: `${resp ? `${resp} · ` : ""}prazo ${formatarData(t.prazo_interno)}`, href: `/escritorio/obrigacoes?empresa=${empresaId}` };
      if (t.status === "concluida" || t.status === "dispensada") r.feitos.push({ ...item, detalhe: `${item.detalhe} · ${t.concluida_em ? `feita em ${formatarData(t.concluida_em)}` : t.status}`, tom: "ok" });
      else r.faltam.push({ ...item, tom: t.prazo_interno && t.prazo_interno < hoje ? "perigo" : undefined });
    }
  }
  if (etapa === "notas") {
    const { data: notas } = await db
      .from("documentos_fiscais")
      .select("operacao")
      .eq("empresa_id", empresaId)
      .gte("data_emissao", `${comp}T00:00:00-03:00`)
      .lte("data_emissao", `${fim}T23:59:59-03:00`)
      .limit(5000);
    const ent = (notas ?? []).filter((n) => n.operacao === "entrada").length;
    const sai = (notas ?? []).filter((n) => n.operacao === "saida").length;
    r.rotuloFeitos = "Notas do mês no portal";
    r.feitos = [
      { id: "saida", titulo: `${sai} nota(s) de saída (vendas e serviços)`, detalhe: null, href: `${base}/relatorio-notas` },
      { id: "entrada", titulo: `${ent} nota(s) de entrada (compras)`, detalhe: null, href: `${base}/notas-automaticas` },
    ];
  } else if (etapa === "extrato") {
    const { data: contas } = await db
      .from("contas_financeiras")
      .select("id, nome, tipo, extratos:extrato_saldos(data)")
      .eq("empresa_id", empresaId)
      .eq("ativa", true)
      .neq("tipo", "caixa")
      .order("nome");
    r.rotuloFeitos = "Extratos até o fim do mês";
    for (const c of contas ?? []) {
      const datas = ((c.extratos as unknown as { data: string }[] | null) ?? []).map((x) => x.data).sort();
      const ultima = datas.at(-1) ?? null;
      const item = { id: c.id, titulo: c.nome, detalhe: ultima ? `extrato até ${formatarData(ultima)}` : "nenhum extrato importado", href: `${base}/conciliacao` };
      if (ultima && ultima >= fim) r.feitos.push({ ...item, tom: "ok" });
      else r.faltam.push(item);
    }
  }

  // Histórico: marcações da etapa, cobranças do mês e conferências de documentos
  const [{ data: marcas }, { data: lembretes }, { data: conferencias }] = await Promise.all([
    db
      .from("operacional_marcacoes")
      .select("situacao, observacao, marcada_em, competencia, autor:perfis!operacional_marcacoes_marcada_por_fkey(nome)")
      .eq("empresa_id", empresaId)
      .eq("etapa", etapa)
      .or(`competencia.eq.${comp},competencia.is.null`),
    db.from("lembretes").select("tipo, regra, created_at, destinatarios").eq("empresa_id", empresaId).gte("created_at", `${comp}T00:00:00Z`).lte("created_at", `${somarMeses(comp, 2)}T00:00:00Z`).order("created_at", { ascending: false }).limit(5),
    etapa === "documentos"
      ? db
          .from("documento_historico")
          .select("acao, status_novo, alterado_em, autor:perfis!documento_historico_alterado_por_fkey(nome), documento:documentos!inner(titulo, nome_original, competencia)")
          .eq("empresa_id", empresaId)
          .eq("documento.competencia", comp)
          .order("alterado_em", { ascending: false })
          .limit(6)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const nome = (v: unknown) => (v as { nome: string } | null)?.nome ?? "alguém";
  for (const m of marcas ?? [])
    r.historico.push({ quando: m.marcada_em, texto: `${nome(m.autor)} marcou ${m.situacao === "concluida" ? "como feita" : "como não se aplica"}${m.competencia ? "" : " (todos os meses)"}${m.observacao ? `: ${m.observacao}` : ""}` });
  if (etapa === "documentos")
    for (const l of lembretes ?? []) r.historico.push({ quando: l.created_at, texto: `Cliente cobrado (${l.tipo === "manual" ? "pela equipe" : `automático ${l.regra ?? ""}`.trim()})` });
  for (const c of conferencias ?? []) {
    const d = c.documento as unknown as { titulo: string | null; nome_original: string } | null;
    r.historico.push({ quando: c.alterado_em, texto: `${nome(c.autor)}: ${d?.titulo ?? d?.nome_original ?? "documento"} → ${c.status_novo ?? c.acao}` });
  }
  r.historico.sort((a, b) => b.quando.localeCompare(a.quando));
  r.historico = r.historico.slice(0, 8);
  return sucesso(undefined, r);
}

/** A equipe dá um documento pedido como recebido (com justificativa se faltar arquivo conferido). */
export async function darItemComoRecebido(itemId: string, observacao: string): Promise<ResultadoAcao> {
  const s = await exigirSessao();
  if (!UUID.test(itemId)) return falha("Item inválido.");
  const { error } = await s.supabase.rpc("concluir_item_checklist", { p_item_id: itemId, p_observacao: observacao.trim().slice(0, 500) || undefined });
  if (error) return falha(mensagemErro(error));
  revalidatePath("/escritorio/mapa");
  return sucesso("Documento dado como recebido.");
}
