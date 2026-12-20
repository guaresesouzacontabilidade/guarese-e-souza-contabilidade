import type { Metadata } from "next";
import { NovoCompromisso } from "@/components/calendario/novo-compromisso";
import { Suspense } from "react";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { CalendarioEmpresa, type EventoCalendario } from "@/components/calendario/calendario-empresa";
import { competenciaAtual, hojeISO, lerCompetencia, ultimoDiaDoMes } from "@/lib/competencia";
import { formatarData } from "@/lib/formatos";
import { parametro } from "@/lib/busca";

export const metadata: Metadata = { title: "Calendário" };

/**
 * Calendário da empresa: junta o que vence no mês, cada coisa só para quem
 * pode ver (guias e documentos com "documentos.ver", contas com
 * "financeiro.ver", solicitações com "mensagens.usar"). Competência e
 * vencimento aparecem separados.
 */
export default async function PaginaCalendario({ params, searchParams }: PageProps<"/e/[empresaId]/calendario">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("documentos.ver") && !ctx.pode("financeiro.ver")) return <Alerta tom="alerta">Seu acesso não inclui o calendário desta empresa.</Alerta>;
  const hoje = hojeISO();
  const mes = lerCompetencia(parametro(sp, "mes")) ?? competenciaAtual();
  const ini = mes.slice(0, 10);
  const fim = ultimoDiaDoMes(mes);
  const base = `/e/${empresaId}`;
  const verDocs = ctx.pode("documentos.ver");
  const verFin = ctx.pode("financeiro.ver") && !ctx.acesso.ferramentas_desligadas.includes("financeiro");
  // Ferramentas desligadas pelo escritório não aparecem no calendário
  const desligada = (f: string) => ctx.acesso.ferramentas_desligadas.includes(f as never);
  const verGuias = verDocs && !desligada("agenda");
  const verVenc = verDocs && !desligada("vencimentos");
  const verSol = ctx.pode("mensagens.usar") && !desligada("solicitacoes");
  const vazio = Promise.resolve({ data: [] as never[] });

  const [guias, contas, venc, itens, sols, meus] = await Promise.all([
    verGuias
      ? ctx.supabase
          .from("documentos")
          .select("id, titulo, nome_original, competencia, vencimento, valor, pagamento:guia_pagamentos!guia_pagamentos_guia_fk(pago_em)")
          .eq("empresa_id", empresaId)
          .eq("direcao", "escritorio")
          .eq("categoria_codigo", "esc_guia")
          .not("publicado_em", "is", null)
          .is("excluido_em", null)
          .gte("vencimento", ini)
          .lte("vencimento", fim)
      : vazio,
    verFin
      ? ctx.supabase
          .from("lancamentos")
          .select("id, tipo, descricao, data_vencimento, valor_previsto, valor_baixado, situacao")
          .eq("empresa_id", empresaId)
          .eq("status_revisao", "confirmado")
          .in("situacao", ["aberto", "parcial"])
          .gte("data_vencimento", ini)
          .lte("data_vencimento", fim)
          .limit(300)
      : vazio,
    verVenc ? ctx.supabase.from("vencimentos").select("id, descricao, validade").eq("empresa_id", empresaId).eq("situacao", "ativo").gte("validade", ini).lte("validade", fim) : vazio,
    verDocs
      ? ctx.supabase.from("checklist_itens").select("id, titulo, prazo, status, competencia").eq("empresa_id", empresaId).in("status", ["pendente", "correcao"]).gte("prazo", ini).lte("prazo", fim)
      : vazio,
    verSol ? ctx.supabase.from("solicitacoes").select("id, numero, titulo, prazo, status").eq("empresa_id", empresaId).not("prazo", "is", null).gte("prazo", ini).lte("prazo", fim) : vazio,
    // Compromissos da própria pessoa (o banco só devolve os dela)
    ctx.supabase.from("compromissos").select("id, titulo, data, hora, observacao").eq("empresa_id", empresaId).gte("data", ini).lte("data", fim),
  ]);

  const tomPrazo = (d: string): EventoCalendario["tom"] => (d < hoje ? "perigo" : d === hoje ? "alerta" : "info");
  const eventos: EventoCalendario[] = [
    ...(guias.data ?? []).map((g) => {
      const pago = Array.isArray(g.pagamento) ? g.pagamento.length > 0 : Boolean(g.pagamento);
      return {
        id: `g-${g.id}`,
        data: g.vencimento as string,
        tipo: "imposto" as const,
        titulo: g.titulo ?? g.nome_original,
        competencia: g.competencia,
        valor: g.valor == null ? null : Number(g.valor),
        situacao: pago ? "Pagamento informado" : (g.vencimento as string) < hoje ? "Vencida" : "A vencer",
        tom: pago ? ("sucesso" as const) : tomPrazo(g.vencimento as string),
        href: `${base}/documentos/${g.id}`,
        acao: "Ver guia",
      };
    }),
    ...(contas.data ?? []).map((l) => ({
      id: `l-${l.id}`,
      data: l.data_vencimento as string,
      tipo: (l.tipo === "receber" ? "receber" : "pagar") as "pagar" | "receber",
      titulo: l.descricao as string,
      valor: Number(l.valor_previsto) - Number(l.valor_baixado),
      situacao: (l.data_vencimento as string) < hoje ? "Vencida" : l.situacao === "parcial" ? "Parcial" : "Em aberto",
      tom: tomPrazo(l.data_vencimento as string),
      href: `${base}/financeiro/${l.tipo}/${l.id}`,
      acao: l.tipo === "receber" ? "Receber" : "Pagar",
    })),
    ...(venc.data ?? []).map((v) => ({
      id: `v-${v.id}`,
      data: v.validade as string,
      tipo: "certificado" as const,
      titulo: v.descricao as string,
      situacao: (v.validade as string) < hoje ? "Vencido" : "Vence neste dia",
      tom: (v.validade as string) < hoje ? ("perigo" as const) : ("alerta" as const),
      href: `${base}/vencimentos`,
      acao: "Ver",
    })),
    ...(itens.data ?? []).map((i) => ({
      id: `d-${i.id}`,
      data: i.prazo as string,
      tipo: "documento" as const,
      titulo: `Enviar: ${i.titulo}`,
      competencia: i.competencia,
      situacao: i.status === "correcao" ? "Precisa de correção" : (i.prazo as string) < hoje ? "Atrasado" : "A enviar",
      tom: i.status === "correcao" || (i.prazo as string) < hoje ? ("perigo" as const) : ("alerta" as const),
      href: `${base}/enviar?item=${i.id}`,
      acao: "Enviar documento",
    })),
    ...(sols.data ?? []).map((s) => ({
      id: `s-${s.id}`,
      data: s.prazo as string,
      tipo: "solicitacao" as const,
      titulo: `Solicitação nº ${s.numero}: ${s.titulo}`,
      situacao: `Prazo estimado ${formatarData(s.prazo as string)}`,
      tom: "info" as const,
      href: `${base}/solicitacoes/${s.id}`,
      acao: "Acompanhar",
    })),
    ...(meus.data ?? []).map((c) => ({
      id: `c-${c.id}`,
      data: c.data,
      tipo: "compromisso" as const,
      titulo: `${c.hora ? `${c.hora.slice(0, 5)} · ` : ""}${c.titulo}`,
      situacao: c.observacao ? c.observacao.slice(0, 80) : "Compromisso seu",
      tom: "info" as const,
      href: `${base}/calendario?dia=${c.data}`,
      acao: "Ver",
      apagar: { empresaId, id: c.id },
    })),
  ].sort((a, b) => a.data.localeCompare(b.data));

  return (
    <>
      <CabecalhoPagina
        titulo="Calendário"
        descricao="Impostos, contas a pagar e a receber, certificados e licenças, documentos a enviar, solicitações e os seus compromissos. Toque num dia para ver o que tem nele."
        acoes={<NovoCompromisso empresaId={empresaId} dataInicial={hoje} />}
      />
      <Suspense>
        <CalendarioEmpresa eventos={eventos} mes={ini} hoje={hoje} />
      </Suspense>
      <p className="mt-4 text-xs text-muted-foreground">
        Salários, encargos e obrigações trabalhistas aparecem aqui quando o escritório publica as guias. Compromissos personalizados ainda não podem ser criados pelo calendário.
      </p>
    </>
  );
}
