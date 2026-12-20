import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Building2, FileCheck2, Upload } from "lucide-react";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { Button } from "@/components/ui/button";
import { competenciaAtual, hojeISO, somarDias, somarMeses } from "@/lib/competencia";
import { formatarCompetencia, formatarData, formatarDocumento, nomeMes } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";
import { calcularPrevisao, receitaDoMes, type DadosPrevisao } from "@/lib/calculos/previsao";
import { situacaoVencimento } from "@/lib/vencimentos/rotulos";
import { MarcaEmpresa } from "@/components/empresas/marca-empresa";
import { BarrasMeses, CabecaDia, diasDaSemana } from "@/components/painel/blocos";
import { Andamento, Linhas, Secao } from "@/components/painel/razao";
import { AlternarValores } from "@/components/painel/ocultar-valores";
import { SeletorPeriodo } from "@/components/painel/periodo";
import { GraficoFluxo, type FaixaFluxo } from "@/components/painel/grafico-fluxo";
import { AtalhosCelular, AtalhosPainel, type Atalho } from "@/components/painel/atalhos";
import { CarrosselIndicadores, type Indicador } from "@/components/painel/carrossel-indicadores";
import { lerPeriodo, variacao as variacaoPct } from "@/lib/painel/periodo";
import { REGIMES } from "@/lib/rotulos";
import { ordenarPorPerfil, perfilDoPainel } from "@/lib/painel/perfil";
import { cn } from "@/lib/utils";
import type { Ferramenta } from "@/lib/empresas/ferramentas";

export const metadata: Metadata = { title: "Visão geral" };

type Evento = { texto: string; tom: "sucesso" | "alerta" | "perigo" | "escuro"; href: string };

/** Dias até a data (negativo = já passou). */
function diasAte(data: string, hoje: string) {
  return Math.round((new Date(`${data}T12:00:00Z`).getTime() - new Date(`${hoje}T12:00:00Z`).getTime()) / 86_400_000);
}

export default async function VisaoGeralEmpresa({ params, searchParams }: PageProps<"/e/[empresaId]">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  const { acesso, sessao } = ctx;
  const base = `/e/${empresaId}`;
  const hoje = hojeISO();
  const comp = somarMeses(competenciaAtual(), -1);
  const semana = diasDaSemana(hoje);
  const verDocs = ctx.pode("documentos.ver");
  const conversar = ctx.pode("mensagens.usar");
  // Ferramentas desligadas pelo escritório não aparecem no painel
  const ligada = (f: Ferramenta) => !acesso.ferramentas_desligadas.includes(f);
  const verAgenda = verDocs && ligada("agenda");
  const verVencimentos = verDocs && ligada("vencimentos");

  const verFinanceiro = ctx.pode("financeiro.ver") && ligada("financeiro");
  const faixa = lerPeriodo(sp, hoje);
  const [resumo, itens, guiasRes, aguardando, dadosPrevisao, vencendo, saidas, entradas, painelFin, periodoRes, anteriorRes] = await Promise.all([
    verDocs ? ctx.supabase.rpc("resumo_checklist", { p_empresa_id: empresaId, p_competencia: comp }) : Promise.resolve({ data: null }),
    verDocs
      ? ctx.supabase.from("checklist_itens").select("id, titulo, prazo, status, competencia").eq("empresa_id", empresaId).in("status", ["pendente", "correcao"]).order("prazo").limit(30)
      : Promise.resolve({ data: [] }),
    verAgenda
      ? ctx.supabase
          .from("documentos")
          .select("id, titulo, nome_original, vencimento, valor, pagamento:guia_pagamentos!guia_pagamentos_guia_fk(pago_em)")
          .eq("empresa_id", empresaId)
          .eq("direcao", "escritorio")
          .eq("categoria_codigo", "esc_guia")
          .not("publicado_em", "is", null)
          .is("excluido_em", null)
          .gte("vencimento", somarDias(hoje, -45))
          .lte("vencimento", somarDias(hoje, 90))
          .order("vencimento")
          .limit(40)
      : Promise.resolve({ data: [] }),
    conversar
      ? ctx.supabase
          .from("conversas")
          .select("id", { count: "exact", head: true })
          .eq("empresa_id", empresaId)
          .eq("status", "aberta")
          .eq("aguardando", ctx.equipe ? "escritorio" : "cliente")
      : Promise.resolve({ count: 0 }),
    ctx.pode("calculos.ver") ? ctx.supabase.rpc("dados_previsao_impostos", { p_empresa_id: empresaId, p_competencia: comp }) : Promise.resolve({ data: null }),
    verVencimentos
      ? ctx.supabase.from("vencimentos").select("id, descricao, validade", { count: "exact" }).eq("empresa_id", empresaId).eq("situacao", "ativo").lte("validade", somarDias(hoje, 30)).order("validade").limit(6)
      : Promise.resolve({ data: [], count: 0 }),
    verDocs
      ? ctx.supabase
          .from("documentos_fiscais")
          .select("id", { count: "exact", head: true })
          .eq("empresa_id", empresaId)
          .eq("competencia", comp)
          .eq("operacao", "saida")
          .eq("relacionado_empresa", true)
          .eq("cancelada_evento", false)
      : Promise.resolve({ count: null }),
    verDocs
      ? ctx.supabase
          .from("documentos_fiscais")
          .select("id", { count: "exact", head: true })
          .eq("empresa_id", empresaId)
          .eq("competencia", comp)
          .eq("operacao", "entrada")
          .eq("relacionado_empresa", true)
          .eq("cancelada_evento", false)
      : Promise.resolve({ count: null }),
    verFinanceiro ? ctx.supabase.rpc("financeiro_painel", { p_empresa_id: empresaId }) : Promise.resolve({ data: null }),
    // Números do período escolhido e do período anterior (mesmo tamanho), para comparar
    verFinanceiro
      ? ctx.supabase.rpc("painel_empresa_periodo", { p_empresa_id: empresaId, p_inicio: faixa.inicio, p_fim: faixa.fim, p_passo: faixa.passo })
      : Promise.resolve({ data: null }),
    verFinanceiro
      ? ctx.supabase.rpc("painel_empresa_periodo", { p_empresa_id: empresaId, p_inicio: faixa.anteriorInicio, p_fim: faixa.anteriorFim, p_passo: faixa.passo })
      : Promise.resolve({ data: null }),
  ]);

  const nomeEmpresa = acesso.nome_fantasia ?? acesso.razao_social;
  const primeiroNome = sessao.perfil.nome.split(" ")[0];
  const r = resumo.data as { total: number; percentual: number | null; pendentes: number; atrasados: number; correcao: number; enviados: number; concluidos: number } | null;
  const pendentes = itens.data ?? [];

  // Previsão de impostos e faturamento dos 12 meses (das notas ou da receita informada)
  const dados = dadosPrevisao.data as unknown as DadosPrevisao | null;
  const previsao = dados ? calcularPrevisao(dados) : null;
  const previsaoOk = previsao && previsao.situacao !== "sem_parametros" && previsao.situacao !== "competencia_nao_suportada";
  // O cliente vê a previsão quando os documentos do mês chegaram (a equipe vê sempre)
  const previsaoVisivel = Boolean(previsaoOk && (ctx.equipe || !previsao!.checklist.faltantes.length));
  const faturamento = dados
    ? Array.from({ length: 12 }, (_, i) => {
        const c = somarMeses(comp, i - 11);
        const m = dados.meses.find((x) => x.competencia.slice(0, 7) === c.slice(0, 7));
        return { rotulo: nomeMes(Number(c.slice(5, 7)), true), valor: receitaDoMes(m).total.toNumber() };
      })
    : [];
  const temFaturamento = faturamento.some((m) => m.valor > 0);
  const fatMes = faturamento.at(-1)?.valor ?? 0;
  const linhasImposto = previsaoVisivel ? previsao!.linhas.filter((l) => l.grupo === "pagar" && l.valor.gt(0)) : [];
  const totalImpostos = previsaoVisivel ? previsao!.totalPagar.toNumber() : 0;

  // Guias publicadas pelo escritório: a próxima a pagar vai para o destaque
  const guias = (guiasRes.data ?? []).map((g) => ({
    id: g.id,
    titulo: g.titulo ?? g.nome_original,
    vencimento: g.vencimento as string,
    valor: g.valor == null ? null : Number(g.valor),
    pago: Boolean(Array.isArray(g.pagamento) ? g.pagamento.length : g.pagamento),
  }));
  const proxima = guias.find((g) => !g.pago);

  // A semana: guias, documentos a enviar e vencimentos de cada dia
  const eventos = new Map<string, Evento[]>();
  const juntar = (data: string, e: Evento) => eventos.set(data, [...(eventos.get(data) ?? []), e]);
  for (const g of guias) {
    if (g.vencimento < semana[0].data || g.vencimento > semana[6].data) continue;
    juntar(g.vencimento, { texto: `${g.titulo}${g.pago ? " · pago" : g.valor != null ? ` · ${formatarMoeda(g.valor)}` : ""}`, tom: g.pago ? "sucesso" : "escuro", href: `${base}/agenda` });
  }
  for (const i of pendentes) {
    if (i.prazo < semana[0].data || i.prazo > semana[6].data) continue;
    juntar(i.prazo, { texto: `Enviar: ${i.titulo}`, tom: "alerta", href: `${base}/enviar?item=${i.id}` });
  }
  for (const v of vencendo.data ?? []) {
    if (v.validade < semana[0].data || v.validade > semana[6].data) continue;
    juntar(v.validade, { texto: `Vence: ${v.descricao}`, tom: "perigo", href: `${base}/vencimentos` });
  }

  // Atalhos que a pessoa pode escolher (só o que o acesso e as ferramentas permitem)
  const transporte = acesso.loja && acesso.gestao_modalidade === "notas";
  const hotel = acesso.loja && acesso.gestao_modalidade === "hotel";
  const clinica = acesso.loja && acesso.gestao_modalidade === "veterinaria";
  const fisio = acesso.loja && acesso.gestao_modalidade === "fisioterapia";
  const advocacia = acesso.loja && acesso.gestao_modalidade === "advocacia";
  const lojaComum = acesso.loja && !transporte && !hotel && !clinica && !fisio && !advocacia;
  const editarFin = verFinanceiro && ctx.pode("financeiro.editar");
  const opcoesAtalhos = (
    [
      editarFin ? { id: "receita", rotulo: "Registrar receita", href: `${base}/financeiro/receber/novo` } : null,
      editarFin ? { id: "despesa", rotulo: "Registrar despesa", href: `${base}/financeiro/pagar/novo` } : null,
      lojaComum && ctx.pode("gestao.vender") ? { id: "venda", rotulo: "Realizar venda", href: `${base}/loja/vender` } : null,
      ctx.pode("nfse.emitir") ? { id: "nota-servico", rotulo: "Emitir nota de serviço", href: `${base}/notas-servico/nova` } : null,
      ctx.pode("nfe.emitir") && !transporte ? { id: "nota-produto", rotulo: "Emitir nota de produto", href: `${base}/notas-produto/nova` } : null,
      ctx.pode("documentos.enviar") ? { id: "enviar", rotulo: "Enviar documento", href: `${base}/enviar` } : null,
      conversar ? { id: "contador", rotulo: "Falar com o contador", href: `${base}/mensagens` } : null,
      verAgenda ? { id: "agenda", rotulo: "Pagamentos e prazos", href: `${base}/agenda` } : null,
      transporte && ctx.pode("nfe.emitir") ? { id: "carregamentos", rotulo: "Ordens de carregamento", href: `${base}/loja/carregamentos` } : null,
      ctx.pode("cte.configurar") || (ctx.pode("cte.emitir") && acesso.cte) ? { id: "cte", rotulo: "Emitir CT-e", href: `${base}/cte` } : null,
      hotel && ctx.pode("gestao.vender") ? { id: "reserva", rotulo: "Nova reserva", href: `${base}/hotel/reservas/nova` } : null,
      clinica && ctx.pode("gestao.vender") ? { id: "clinica", rotulo: "Agenda da clínica", href: `${base}/veterinaria/agenda` } : null,
      fisio && ctx.pode("gestao.vender") ? { id: "agenda-clinica", rotulo: "Agenda da clínica", href: `${base}/fisioterapia/agenda` } : null,
      advocacia && !ctx.equipe ? { id: "processos", rotulo: "Processos", href: `${base}/advocacia/processos` } : null,
      advocacia && !ctx.equipe ? { id: "documento-adv", rotulo: "Novo documento", href: `${base}/advocacia/documentos/novo` } : null,
      verDocs ? { id: "documentos", rotulo: "Documentos", href: `${base}/documentos` } : null,
      verAgenda ? { id: "impostos", rotulo: "Impostos e guias", href: `${base}/agenda` } : null,
      verFinanceiro ? { id: "financeiro", rotulo: "Financeiro", href: `${base}/financeiro` } : null,
      verVencimentos ? { id: "certificado", rotulo: "Certificados e licenças", href: `${base}/vencimentos` } : null,
      ctx.pode("rh.gerenciar") || ctx.pode("escalas.gerenciar") ? { id: "funcionarios", rotulo: "Funcionários", href: `${base}/rh/funcionarios` } : null,
      conversar && ligada("solicitacoes") ? { id: "solicitacoes", rotulo: "Solicitações", href: `${base}/solicitacoes` } : null,
      // Atalhos de cada perfil (só aparecem para quem pode usar)
      lojaComum && ctx.pode("gestao.vender") ? { id: "orcamento", rotulo: "Fazer orçamento", href: `${base}/loja/orcamento` } : null,
      lojaComum && ctx.pode("gestao.vender") ? { id: "clientes", rotulo: "Clientes", href: `${base}/loja/clientes` } : null,
      lojaComum && ctx.pode("gestao.vender") ? { id: "produtos", rotulo: "Produtos e estoque", href: `${base}/loja/produtos` } : null,
      ligada("escalas") && (ctx.pode("escalas.gerenciar") || ctx.pode("escalas.ver")) ? { id: "escalas", rotulo: "Escalas e equipe por horário", href: `${base}/escalas` } : null,
      ligada("escalas") && (ctx.pode("rh.gerenciar") || ctx.pode("rh.tarefas")) ? { id: "tarefas", rotulo: "Tarefas da equipe", href: `${base}/rh/tarefas` } : null,
      verFinanceiro ? { id: "resultado", rotulo: "Resultado do mês (DRE)", href: `${base}/financeiro/relatorios/dre` } : null,
      verFinanceiro ? { id: "relatorios", rotulo: "Relatórios", href: `${base}/relatorios` } : null,
      editarFin ? { id: "conciliacao", rotulo: "Conciliação bancária", href: `${base}/conciliacao` } : null,
      verDocs ? { id: "calendario", rotulo: "Calendário e compromissos", href: `${base}/calendario` } : null,
      ctx.equipe ? { id: "pendencias", rotulo: "Pendências do mês", href: `${base}/pendencias` } : null,
      ctx.equipe ? { id: "fechamento", rotulo: "Fechamento", href: `${base}/fechamento` } : null,
    ] satisfies (Atalho | null)[]
  ).filter((a) => a !== null) as Atalho[];
  // Experiência por perfil: os atalhos do trabalho da pessoa vêm primeiro (ela pode trocar quando quiser)
  const perfil = perfilDoPainel(acesso.papel, ctx.pode);
  const opcoesOrdenadas = ordenarPorPerfil(opcoesAtalhos, perfil);
  const atalhosPadrao = opcoesOrdenadas.slice(0, 6).map((a) => a.id);
  const atalhosCelular = opcoesOrdenadas.slice(0, 4).map((a) => a.id);

  const mesComp = nomeMes(Number(comp.slice(5, 7)));
  const corEvento = { sucesso: "bg-sucesso-bg text-sucesso-fg", alerta: "bg-alerta-bg text-alerta-fg", perigo: "bg-perigo-bg text-perigo-fg", escuro: "bg-foreground text-background" };
  const fin = painelFin.data as {
    saldo_disponivel?: number;
    contas?: { id: string; nome: string; saldo: number; disponivel: boolean }[];
    titulos?: Record<"receber" | "pagar", Record<"vencido" | "hoje" | "total", { total: number; qtd: number }>>;
    pendencias?: { sugeridos?: number };
  } | null;
  const saldo = fin ? Number(fin.saldo_disponivel ?? 0) : null;
  const contasDisponiveis = (fin?.contas ?? []).filter((c) => c.disponivel).length;
  const contasLista = (fin?.contas ?? []).filter((c) => c.disponivel).slice(0, 4);
  const titulo = (tp: "receber" | "pagar", k: "vencido" | "hoje" | "total") => fin?.titulos?.[tp]?.[k] ?? { total: 0, qtd: 0 };
  const diasProxima = proxima ? diasAte(proxima.vencimento, hoje) : null;

  // Números do período (financeiro) e a comparação com o período anterior
  type NumerosPeriodo = { entradas: number; saidas: number; receitas: number; despesas: number; notas_saida: number; qtd_notas: number; qtd_lancamentos: number; qtd_baixas: number; serie: FaixaFluxo[] };
  const p = periodoRes.data as NumerosPeriodo | null;
  const pa = anteriorRes.data as NumerosPeriodo | null;
  const num = (v: unknown) => Number(v ?? 0);
  const resultado = p ? num(p.receitas) - num(p.despesas) : 0;
  const resultadoAnt = pa ? num(pa.receitas) - num(pa.despesas) : 0;
  const fluxo = p ? num(p.entradas) - num(p.saidas) : 0;
  const nomePeriodo = faixa.periodo === "hoje" ? "hoje" : faixa.periodo === "ano" ? `em ${hoje.slice(0, 4)}` : `de ${formatarData(faixa.inicio)} a ${formatarData(faixa.fim)}`;
  const metricas = p
    ? [
        verDocs
          ? {
              rotulo: "Faturamento",
              valor: num(p.notas_saida),
              anterior: pa ? num(pa.notas_saida) : 0,
              detalhe: p.qtd_notas ? `${p.qtd_notas} nota(s) de saída emitida(s)` : "nenhuma nota de saída no período",
              href: ligada("notas_automaticas") ? `${base}/notas-automaticas` : undefined,
              bom: "sobe" as const,
            }
          : null,
        { rotulo: "Entradas", valor: num(p.entradas), anterior: pa ? num(pa.entradas) : 0, detalhe: "recebido no período", href: `${base}/financeiro/receber?situacao=quitado`, bom: "sobe" as const },
        { rotulo: "Despesas pagas", valor: num(p.saidas), anterior: pa ? num(pa.saidas) : 0, detalhe: "saídas do caixa no período", href: `${base}/financeiro/pagar?situacao=quitado`, bom: "desce" as const },
        {
          rotulo: "Resultado",
          valor: resultado,
          anterior: resultadoAnt,
          detalhe: p.qtd_lancamentos ? "receitas − despesas lançadas (competência)" : "sem lançamentos no período",
          href: `${base}/financeiro/relatorios`,
          bom: "sobe" as const,
          sinal: true,
        },
      ].filter((m): m is NonNullable<typeof m> => m !== null)
    : [];

  // Próximas ações: avisos com o que fazer agora, do mais urgente ao menos
  type Acao = { texto: string; detalhe?: string; href: string; botao: string; tom: "perigo" | "alerta" | "info" };
  const proximasAcoes: Acao[] = [];
  const atrasadosDocs = pendentes.filter((i) => i.prazo < hoje).length;
  if (titulo("pagar", "vencido").qtd)
    proximasAcoes.push({
      texto: `${titulo("pagar", "vencido").qtd} conta(s) a pagar vencida(s)`,
      detalhe: `${formatarMoeda(titulo("pagar", "vencido").total)} em atraso`,
      href: `${base}/financeiro/pagar?prazo=vencido&revisao=confirmado`,
      botao: "Ver contas",
      tom: "perigo",
    });
  if (titulo("pagar", "hoje").qtd)
    proximasAcoes.push({
      texto: `Existem ${titulo("pagar", "hoje").qtd} conta(s) vencendo hoje`,
      detalhe: formatarMoeda(titulo("pagar", "hoje").total),
      href: `${base}/financeiro/pagar?prazo=hoje&revisao=confirmado`,
      botao: "Pagar",
      tom: "alerta",
    });
  if (proxima)
    proximasAcoes.push({
      texto: "Existe uma guia disponível para pagamento",
      detalhe: `${proxima.titulo} · ${diasProxima! < 0 ? `venceu em ${formatarData(proxima.vencimento)}` : diasProxima === 0 ? "vence hoje" : `vence em ${formatarData(proxima.vencimento)}`}${proxima.valor != null ? ` · ${formatarMoeda(proxima.valor)}` : ""}`,
      href: `${base}/documentos/${proxima.id}`,
      botao: "Ver guia",
      tom: diasProxima! <= 0 ? "perigo" : "alerta",
    });
  if (pendentes.length && ctx.pode("documentos.enviar"))
    proximasAcoes.push({
      texto: `Você possui ${pendentes.length} documento(s) pendente(s)`,
      detalhe: atrasadosDocs ? `${atrasadosDocs} com o prazo vencido` : `próximo prazo ${formatarData(pendentes[0].prazo)}`,
      href: `${base}/pendencias`,
      botao: "Enviar",
      tom: atrasadosDocs ? "perigo" : "alerta",
    });
  if (aguardando.count && conversar)
    proximasAcoes.push({
      texto: ctx.equipe ? `${aguardando.count} conversa(s) esperando o escritório` : "Seu escritório enviou uma mensagem",
      detalhe: `${aguardando.count} conversa(s) esperando sua resposta`,
      href: `${base}/mensagens`,
      botao: "Responder",
      tom: "info",
    });
  if (fin?.pendencias?.sugeridos)
    proximasAcoes.push({
      texto: `Há ${fin.pendencias.sugeridos} nota(s) e lançamento(s) aguardando conferência`,
      detalhe: "Chegaram das notas e do extrato; confira antes de entrarem nos números",
      href: `${base}/financeiro/pagar?revisao=sugerido&situacao=em_aberto`,
      botao: "Conferir",
      tom: "info",
    });
  if (titulo("receber", "vencido").qtd)
    proximasAcoes.push({
      texto: `${titulo("receber", "vencido").qtd} recebimento(s) em atraso`,
      detalhe: `${formatarMoeda(titulo("receber", "vencido").total)} a cobrar`,
      href: `${base}/financeiro/receber?prazo=vencido&revisao=confirmado`,
      botao: "Cobrar",
      tom: "alerta",
    });
  // Certificados, alvarás e certidões: um aviso só, com o mais urgente em destaque
  const venc = vencendo.data ?? [];
  if (venc.length) {
    const qtd = vencendo.count ?? venc.length;
    proximasAcoes.push({
      texto: `Documentos vencendo: ${qtd} ${qtd === 1 ? "certificado, alvará ou certidão" : "certificados, alvarás ou certidões"}`,
      detalhe: `${venc[0].descricao} · ${situacaoVencimento(venc[0].validade, hoje).rotulo.toLowerCase()} (${formatarData(venc[0].validade)})`,
      href: `${base}/vencimentos`,
      botao: "Ver vencimentos",
      tom: venc.some((v) => situacaoVencimento(v.validade, hoje).tom === "perigo") ? "perigo" : "alerta",
    });
  }
  // Do mais urgente ao menos urgente (a ordem de entrada desempata)
  const pesoTom = { perigo: 0, alerta: 1, info: 2 };
  proximasAcoes.sort((x, y) => pesoTom[x.tom] - pesoTom[y.tom]);
  const corAcao = { perigo: "bg-perigo", alerta: "bg-atencao", info: "bg-info" };
  const urgente = proximasAcoes.find((a) => a.tom === "perigo") ?? null;

  // Resumo do celular: um indicador por cartão, do período escolhido (o saldo e as contas em aberto são de agora)
  const rotuloPeriodo = faixa.periodo === "hoje" ? "hoje" : faixa.periodo === "ano" ? `em ${hoje.slice(0, 4)}` : faixa.periodo === "pers" ? "período escolhido" : `últimos ${faixa.dias} dias`;
  const comparar = (m: (typeof metricas)[number] | undefined) => {
    if (!m) return null;
    const v = variacaoPct(m.valor, m.anterior);
    return v == null ? null : { pct: v, melhor: m.bom === "sobe" ? v >= 0 : v <= 0 };
  };
  const metrica = (r: string) => metricas.find((m) => m.rotulo === r);
  const indicadores: Indicador[] = verFinanceiro
    ? [
        { id: "saldo", rotulo: "Saldo disponível", valor: saldo, periodo: "agora", detalhe: "saldo bancário e caixa registrados no portal", href: `${base}/financeiro/caixa` },
        ...(verDocs ? [{ id: "faturamento", rotulo: "Faturamento", valor: p ? num(p.notas_saida) : null, periodo: rotuloPeriodo, detalhe: "notas de saída emitidas", variacao: comparar(metrica("Faturamento")), href: ligada("notas_automaticas") ? `${base}/notas-automaticas` : undefined }] : []),
        { id: "resultado", rotulo: "Resultado", valor: p && p.qtd_lancamentos ? resultado : null, periodo: rotuloPeriodo, detalhe: "receitas − despesas lançadas (gerencial)", variacao: comparar(metrica("Resultado")), href: `${base}/financeiro/relatorios`, sinal: true },
        { id: "receber", rotulo: "Contas a receber", valor: titulo("receber", "total").total, periodo: "em aberto", detalhe: `${titulo("receber", "total").qtd} título(s)${titulo("receber", "vencido").qtd ? `, ${titulo("receber", "vencido").qtd} vencido(s)` : ""}`, href: `${base}/financeiro/receber` },
        { id: "pagar", rotulo: "Contas a pagar", valor: titulo("pagar", "total").total, periodo: "em aberto", detalhe: `${titulo("pagar", "total").qtd} título(s)${titulo("pagar", "vencido").qtd ? `, ${titulo("pagar", "vencido").qtd} vencido(s)` : ""}`, href: `${base}/financeiro/pagar` },
        ...(previsaoVisivel ? [{ id: "impostos", rotulo: "Impostos a pagar", valor: totalImpostos, periodo: `previsão de ${mesComp}`, detalhe: "estimativa do portal; vale a guia do escritório", href: `${base}/calculos` }] : []),
        { id: "despesas", rotulo: "Despesas pagas", valor: p ? num(p.saidas) : null, periodo: rotuloPeriodo, detalhe: "saídas do caixa no período", variacao: comparar(metrica("Despesas pagas")), href: `${base}/financeiro/pagar?situacao=quitado` },
      ]
    : [];
  const indicadoresPadrao = ["saldo", "faturamento", "resultado", "receber", "pagar", "impostos", "despesas"];

  return (
    <div className="space-y-6">
      {/* Cabeçalho: a marca e o nome da empresa, a competência, o período e "Ocultar valores" */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <MarcaEmpresa
            nome={nomeEmpresa}
            logo={acesso.logo_path ? `/api/empresas/${empresaId}/logo?v=${encodeURIComponent(acesso.logo_atualizado_em ?? "1")}` : null}
            tamanho="md"
            className="hidden w-auto max-w-[9rem] sm:inline-flex"
          />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">
              {ctx.equipe ? "Empresa" : `Olá, ${primeiroNome}`} · {formatarDocumento(acesso.documento)}
              {REGIMES[acesso.regime_tributario ?? ""] ? ` · ${REGIMES[acesso.regime_tributario ?? ""]}` : ""}
            </p>
            <h1 className="truncate text-[1.5rem] font-semibold tracking-tight text-titulo sm:text-[1.75rem]">{nomeEmpresa}</h1>
            <p className="text-xs text-muted-foreground">
              Competência de trabalho <span className="font-medium text-foreground numero">{formatarCompetencia(comp)}</span>
            </p>
          </div>
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          {verFinanceiro ? <SeletorPeriodo base={base} faixa={faixa} /> : null}
          {verFinanceiro || verAgenda ? <AlternarValores className="hidden md:inline-flex" /> : null}
          {ctx.equipe ? (
            <Link
              href={`/escritorio/empresas/${empresaId}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium transition-colors hover:bg-muted"
            >
              <Building2 className="size-4" aria-hidden /> Cadastro
            </Link>
          ) : null}
        </div>
      </header>

      {/* Celular: o que é urgente logo no alto, o resumo deslizante e os quatro atalhos */}
      {urgente ? (
        <Link href={urgente.href} className="flex items-center gap-3 rounded-2xl border border-perigo/40 bg-perigo-bg px-4 py-3 text-perigo-fg md:hidden">
          <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-perigo" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{urgente.texto}</span>
            {urgente.detalhe ? <span className="block text-xs opacity-90">{urgente.detalhe}</span> : null}
          </span>
          <span className="shrink-0 text-sm font-semibold underline underline-offset-2">{urgente.botao}</span>
        </Link>
      ) : null}
      {indicadores.length ? (
        <div className="md:hidden">
          <CarrosselIndicadores indicadores={indicadores} padrao={indicadoresPadrao} />
        </div>
      ) : null}
      <div className="md:hidden">
        <AtalhosCelular opcoes={opcoesOrdenadas} padrao={atalhosCelular} />
      </div>

      {/* Área financeira, no estilo dos aplicativos de banco: saldo, contas em aberto e os números do período */}
      {verFinanceiro && saldo != null ? (
        <section aria-label="Situação financeira" className="hidden overflow-hidden md:grid rounded-[1.125rem] border border-border bg-card lg:grid-cols-[minmax(0,0.9fr)_minmax(0,2fr)]">
          <div className="flex flex-col justify-between gap-5 bg-institucional p-5 text-institucional-texto [--cor-tarja:rgb(255_255_255/0.22)] sm:p-6">
            <div>
              <p className="text-xs font-medium text-institucional-texto/75">Saldo disponível agora</p>
              <p className="mt-1.5 text-[2rem] font-semibold leading-none tracking-tight numero">
                <span className="valor-sensivel">{formatarMoeda(saldo)}</span>
              </p>
              <p className="mt-2 text-xs text-institucional-texto/70">
                saldo bancário e caixa{contasDisponiveis ? ` em ${contasDisponiveis} conta(s)` : ""}, pelo registrado no portal
              </p>
              {contasLista.length ? (
                <ul className="mt-4 divide-y divide-institucional-texto/10 border-y border-institucional-texto/10 text-sm" aria-label="Contas bancárias e caixa">
                  {contasLista.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0 truncate text-institucional-texto/85">{c.nome}</span>
                      <span className="shrink-0 font-medium numero">
                        <span className="valor-sensivel">{formatarMoeda(Number(c.saldo ?? 0))}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <dl className="grid grid-cols-2 gap-4 border-t border-institucional-texto/15 pt-4 text-sm">
              <div>
                <dt className="text-xs text-institucional-texto/70">A receber em aberto</dt>
                <dd className="mt-0.5 font-semibold numero">
                  <span className="valor-sensivel">{formatarMoeda(titulo("receber", "total").total)}</span>
                </dd>
                <dd className="text-[11px] text-institucional-texto/65">{titulo("receber", "total").qtd} título(s)</dd>
              </div>
              <div>
                <dt className="text-xs text-institucional-texto/70">A pagar em aberto</dt>
                <dd className="mt-0.5 font-semibold numero">
                  <span className="valor-sensivel">{formatarMoeda(titulo("pagar", "total").total)}</span>
                </dd>
                <dd className="text-[11px] text-institucional-texto/65">{titulo("pagar", "total").qtd} título(s)</dd>
              </div>
            </dl>
            <Link href={`${base}/financeiro`} className="inline-flex items-center gap-1.5 text-sm font-medium text-institucional-texto hover:underline">
              Abrir o financeiro <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <div className="min-w-0">
            <dl className={cn("grid grid-cols-2 gap-px border-b border-border bg-border", metricas.length === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
              {metricas.map((m) => {
                const v = variacaoPct(m.valor, m.anterior);
                const melhor = v == null ? null : m.bom === "sobe" ? v >= 0 : v <= 0;
                // O link fica no título e cobre o quadro todo (a lista de definição só aceita dt e dd)
                return (
                  <div
                    key={m.rotulo}
                    className={cn("relative min-w-0 bg-card px-4 py-3.5 sm:px-5", m.href && "transition-colors focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ring hover:bg-muted/50")}
                  >
                    <dt className="text-xs font-medium text-muted-foreground">
                      {m.href ? (
                        <Link href={m.href} className="outline-none after:absolute after:inset-0">
                          {m.rotulo}
                        </Link>
                      ) : (
                        m.rotulo
                      )}
                    </dt>
                    <dd className="mt-1 text-[1.25rem] font-semibold leading-tight tracking-tight numero text-titulo">
                      <span className={cn("valor-sensivel", m.sinal && m.valor < 0 && "text-perigo")}>{formatarMoeda(m.valor)}</span>
                    </dd>
                    <dd className="mt-1 text-[11px] leading-snug text-muted-foreground">{m.detalhe}</dd>
                    {v == null ? null : (
                      <dd className="mt-1 text-[11px] font-medium">
                        <span className={melhor ? "text-sucesso" : "text-perigo"}>
                          {v > 0 ? "▲" : v < 0 ? "▼" : "="} {Math.abs(v)}% <span className="font-normal text-muted-foreground">vs. período anterior</span>
                        </span>
                      </dd>
                    )}
                  </div>
                );
              })}
            </dl>
            <div className="p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[0.95rem] font-semibold text-titulo">Desempenho financeiro</h2>
                <p className="text-xs text-muted-foreground">
                  Fluxo de caixa {nomePeriodo}:{" "}
                  <span className={cn("font-semibold numero valor-sensivel", fluxo < 0 ? "text-perigo" : "text-sucesso")}>
                    {fluxo > 0 ? "+" : ""}
                    {formatarMoeda(fluxo)}
                  </span>
                </p>
              </div>
              {p ? <GraficoFluxo serie={(p.serie ?? []).map((f) => ({ ...f, entradas: num(f.entradas), saidas: num(f.saidas) }))} passo={faixa.passo} /> : null}
              <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                Saldo e fluxo de caixa seguem o que foi recebido e pago no portal; o faturamento vem das notas de saída; o resultado é gerencial (pela competência dos lançamentos). O resultado contábil oficial é o apurado pelo escritório.
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <section aria-labelledby="proximas-acoes" className="flex flex-col rounded-2xl border border-border bg-card">
          <header className="border-b border-border px-4 py-3 sm:px-5">
            <h2 id="proximas-acoes" className="text-[0.95rem] font-semibold text-titulo">
              Precisa da sua atenção
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Do mais urgente ao menos urgente, com o atalho para resolver</p>
          </header>
          {proximasAcoes.length ? (
            <ul className="divide-y divide-border">
              {proximasAcoes.slice(0, 6).map((a) => (
                <li key={a.texto} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <span aria-hidden className={cn("size-2 shrink-0 rounded-full", corAcao[a.tom])} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-titulo">{a.texto}</span>
                    {a.detalhe ? <span className="block text-xs text-muted-foreground">{a.detalhe}</span> : null}
                  </span>
                  <Link href={a.href} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-input px-3 text-xs font-medium transition-colors hover:border-primary hover:text-primary">
                    {a.botao}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 px-4 py-4 text-sm text-sucesso-fg sm:px-5">
              <FileCheck2 className="size-4" /> Tudo em dia: nenhuma conta vencida, guia em aberto ou documento pendente.
            </p>
          )}
        </section>
        <section aria-label="Atalhos do painel" className="hidden space-y-3 md:block">
          <h2 className="text-[0.95rem] font-semibold text-titulo">Atalhos</h2>
          <AtalhosPainel opcoes={opcoesOrdenadas} padrao={atalhosPadrao} />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        {verDocs ? (
          <Secao titulo={`Documentos de ${mesComp}`} subtitulo="O que o escritório precisa para fechar o mês" href={`${base}/pendencias`} rotuloLink="Abrir pendências" className="lg:col-span-2">
            {r && r.total > 0 ? (
              <div className="grid gap-5 sm:grid-cols-2 [&>*]:min-w-0">
                <div className="space-y-4">
                  <Andamento feito={r.concluidos} total={r.total} rotulo="Documentos do mês entregues" legenda={`${r.concluidos} de ${r.total} entregues`} />
                  {ctx.pode("documentos.enviar") ? (
                    <Button asChild tamanho="sm">
                      <Link href={`${base}/enviar`}>
                        <Upload /> Enviar documentos
                      </Link>
                    </Button>
                  ) : null}
                </div>
                {pendentes.length ? (
                  <div>
                    <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Faltam</p>
                    <Linhas
                      itens={[
                        ...pendentes.slice(0, 4).map((i) => ({
                          rotulo: i.titulo,
                          valor: i.prazo < hoje ? "atrasado" : formatarData(i.prazo),
                          tom: i.prazo < hoje ? ("perigo" as const) : ("neutro" as const),
                          href: `${base}/enviar?item=${i.id}`,
                        })),
                        ...(pendentes.length > 4 ? [{ rotulo: `e mais ${pendentes.length - 4}`, valor: "", href: `${base}/pendencias` }] : []),
                      ]}
                    />
                  </div>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-sucesso-fg">
                    <FileCheck2 className="size-4" /> Nenhum documento faltando no momento.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Nenhuma pendência cadastrada para {formatarCompetencia(comp, true)}.</p>
            )}
          </Secao>
        ) : null}

        {temFaturamento ? (
          <Secao
            titulo="Faturamento"
            subtitulo={`Últimos 12 meses · média de ${formatarMoeda(faturamento.reduce((s2, m) => s2 + m.valor, 0) / 12)}`}
            href={`${base}/calculos`}
            rotuloLink="Cálculos e previsão"
            className="lg:col-span-2"
          >
            <div>
              <BarrasMeses
                meses={faturamento}
                rotuloDestaque={formatarMoeda(fatMes)}
                descricao={`Faturamento mensal dos últimos 12 meses; ${formatarCompetencia(comp, true)}: ${formatarMoeda(fatMes)}`}
              />
            </div>
          </Secao>
        ) : null}

        {previsaoVisivel ? (
          <Secao titulo={`Impostos de ${mesComp}`} subtitulo={`Previsão, a pagar em ${formatarCompetencia(previsao!.mesPagamento, true)}`} href={`${base}/calculos`} rotuloLink="Ver o cálculo">
            <p className="text-2xl font-semibold tracking-tight numero text-titulo">
              <span className="valor-sensivel">{formatarMoeda(totalImpostos)}</span>
            </p>
            {linhasImposto.length ? (
              <Linhas itens={linhasImposto.slice(0, 5).map((l) => ({ rotulo: l.tributo, valor: <span className="valor-sensivel">{formatarMoeda(l.valor)}</span> }))} />
            ) : (
              <p className="text-sm text-muted-foreground">Nada a pagar neste mês.</p>
            )}
            <p className="text-xs text-muted-foreground">Estimativa do portal; a guia oficial é a publicada pelo escritório.</p>
            {ctx.equipe && previsao!.checklist.faltantes.length ? <p className="text-xs text-alerta-fg">O cliente ainda não vê: faltam documentos do mês.</p> : null}
          </Secao>
        ) : null}

        {verDocs ? (
          <Secao titulo="Notas do mês" subtitulo={formatarCompetencia(comp, true)} href={ligada("notas_automaticas") ? `${base}/notas-automaticas` : undefined} rotuloLink="Notas automáticas">
            {(saidas.count ?? 0) + (entradas.count ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma nota de {mesComp.toLowerCase()} no portal ainda. Elas aparecem quando os arquivos XML chegam.</p>
            ) : (
              <Linhas
                itens={[
                  { rotulo: "Notas de saída", valor: saidas.count ?? 0 },
                  { rotulo: "Notas de entrada", valor: entradas.count ?? 0 },
                ]}
              />
            )}
          </Secao>
        ) : null}

        {verDocs ? (
          <Secao
            titulo="Esta semana"
            subtitulo="Guias, documentos a enviar e vencimentos"
            href={verAgenda ? `${base}/agenda` : `${base}/pendencias`}
            rotuloLink={verAgenda ? "Agenda de pagamentos" : "Pendências"}
            className="lg:col-span-3"
          >
            {/* No celular: só os dias com algo marcado, um embaixo do outro */}
            <ul className="divide-y divide-border sm:hidden">
              {semana
                .filter((d) => eventos.has(d.data))
                .flatMap((d) =>
                  (eventos.get(d.data) ?? []).map((e, i) => (
                    <li key={`${d.data}-${i}`}>
                      <Link href={e.href} className="flex items-center gap-3 py-2 text-sm">
                        <span className={cn("w-12 shrink-0 text-xs", d.hoje ? "font-semibold text-primary" : "text-muted-foreground")}>
                          {d.dia} {d.numero}
                        </span>
                        <span className="min-w-0 flex-1">{e.texto}</span>
                        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", { sucesso: "bg-sucesso", alerta: "bg-alerta", perigo: "bg-perigo", escuro: "bg-foreground" }[e.tom])} />
                      </Link>
                    </li>
                  )),
                )}
            </ul>
            <div className="-mx-1 hidden overflow-x-auto px-1 pb-1 sm:block">
              <ol className="grid min-w-[640px] grid-cols-7 gap-2">
                {semana.map((d) => {
                  const lista = eventos.get(d.data) ?? [];
                  return (
                    <li key={d.data} className="flex flex-col items-center gap-2">
                      <CabecaDia dia={d} />
                      {lista.slice(0, 2).map((e, i) => (
                        <Link key={i} href={e.href} className={cn("w-full rounded-lg px-2 py-1.5 text-xs leading-snug transition-opacity hover:opacity-85", corEvento[e.tom])}>
                          {e.texto}
                        </Link>
                      ))}
                      {lista.length > 2 ? <span className="text-xs text-muted-foreground">+{lista.length - 2}</span> : null}
                    </li>
                  );
                })}
              </ol>
            </div>
            {eventos.size === 0 ? <p className="text-sm text-muted-foreground">Nenhum pagamento, entrega ou vencimento nesta semana.</p> : null}
          </Secao>
        ) : null}
      </div>
    </div>
  );
}
