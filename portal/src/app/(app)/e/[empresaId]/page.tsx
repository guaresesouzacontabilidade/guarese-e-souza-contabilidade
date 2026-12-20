import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowDownToLine, ArrowUpFromLine, BedDouble, Building2, CalendarDays, CalendarPlus, FileCheck2, FilePen, MessagesSquare, PackageCheck, PawPrint, ReceiptText, Route, Scale, ShoppingCart, Truck, Upload } from "lucide-react";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { Button } from "@/components/ui/button";
import { competenciaAtual, hojeISO, somarDias, somarMeses } from "@/lib/competencia";
import { formatarCompetencia, formatarData, formatarDataHora, formatarDocumento, nomeMes } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";
import { calcularPrevisao, receitaDoMes, type DadosPrevisao } from "@/lib/calculos/previsao";
import { situacaoVencimento } from "@/lib/vencimentos/rotulos";
import { Alerta } from "@/components/ui/feedback";
import { MarcaEmpresa } from "@/components/empresas/marca-empresa";
import { BarrasMeses, CabecaDia, diasDaSemana } from "@/components/painel/blocos";
import { Andamento, Linhas, Secao } from "@/components/painel/razao";
import { AlternarValores } from "@/components/painel/ocultar-valores";
import { REGIMES } from "@/lib/rotulos";
import { cn } from "@/lib/utils";
import type { Ferramenta } from "@/lib/empresas/ferramentas";

export const metadata: Metadata = { title: "Visão geral" };

type Evento = { texto: string; tom: "sucesso" | "alerta" | "perigo" | "escuro"; href: string };

/** Dias até a data (negativo = já passou). */
function diasAte(data: string, hoje: string) {
  return Math.round((new Date(`${data}T12:00:00Z`).getTime() - new Date(`${hoje}T12:00:00Z`).getTime()) / 86_400_000);
}

export default async function VisaoGeralEmpresa({ params }: PageProps<"/e/[empresaId]">) {
  const { empresaId } = await params;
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
  const verSolicitacoes = conversar && ligada("solicitacoes");

  const verFinanceiro = ctx.pode("financeiro.ver") && ligada("financeiro");
  const [resumo, itens, guiasRes, conversas, aguardando, pedidos, dadosPrevisao, vencendo, saidas, entradas, painelFin] = await Promise.all([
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
      ? ctx.supabase.from("conversas").select("id, assunto, aguardando, ultima_mensagem_em").eq("empresa_id", empresaId).eq("status", "aberta").order("ultima_mensagem_em", { ascending: false }).limit(2)
      : Promise.resolve({ data: [] }),
    conversar
      ? ctx.supabase
          .from("conversas")
          .select("id", { count: "exact", head: true })
          .eq("empresa_id", empresaId)
          .eq("status", "aberta")
          .eq("aguardando", ctx.equipe ? "escritorio" : "cliente")
      : Promise.resolve({ count: 0 }),
    verSolicitacoes
      ? ctx.supabase.from("solicitacoes").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).in("status", ["aberta", "em_andamento", "aguardando_cliente"])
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
  const fatAnterior = faturamento.at(-2)?.valor ?? 0;
  const variacao = fatAnterior > 0 ? Math.round(((fatMes - fatAnterior) / fatAnterior) * 100) : null;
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

  // Atalhos conforme o que a pessoa pode fazer (só o que o acesso e as ferramentas permitem)
  const transporte = acesso.loja && acesso.gestao_modalidade === "notas";
  const hotel = acesso.loja && acesso.gestao_modalidade === "hotel";
  const clinica = acesso.loja && acesso.gestao_modalidade === "veterinaria";
  const fisio = acesso.loja && acesso.gestao_modalidade === "fisioterapia";
  const advocacia = acesso.loja && acesso.gestao_modalidade === "advocacia";
  const lojaComum = acesso.loja && !transporte && !hotel && !clinica && !fisio && !advocacia;
  const atalhos = [
    ctx.pode("documentos.enviar") ? { rotulo: "Enviar documentos", href: `${base}/enviar`, icone: Upload } : null,
    advocacia && !ctx.equipe ? { rotulo: "Novo documento", href: `${base}/advocacia/documentos/novo`, icone: FilePen } : null,
    fisio && ctx.pode("gestao.vender") ? { rotulo: "Agenda da clínica", href: `${base}/fisioterapia/agenda`, icone: CalendarPlus } : null,
    hotel && ctx.pode("gestao.vender") ? { rotulo: "Nova reserva", href: `${base}/hotel/reservas/nova`, icone: CalendarPlus } : null,
    clinica && ctx.pode("gestao.vender") ? { rotulo: "Agenda da clínica", href: `${base}/veterinaria/agenda`, icone: PawPrint } : null,
    lojaComum && ctx.pode("gestao.vender") ? { rotulo: "Nova venda", href: `${base}/loja/vender`, icone: ShoppingCart } : null,
    verFinanceiro ? { rotulo: "Contas a pagar", href: `${base}/financeiro/pagar`, icone: ArrowUpFromLine } : null,
    verFinanceiro ? { rotulo: "Contas a receber", href: `${base}/financeiro/receber`, icone: ArrowDownToLine } : null,
    transporte && ctx.pode("nfe.emitir") ? { rotulo: "Ordens de carregamento", href: `${base}/loja/carregamentos`, icone: Truck } : null,
    ctx.pode("nfe.emitir") ? { rotulo: "Emitir nota de produto", href: `${base}/notas-produto`, icone: PackageCheck } : null,
    ctx.pode("nfse.emitir") ? { rotulo: "Emitir nota de serviço", href: `${base}/notas-servico`, icone: ReceiptText } : null,
    ctx.pode("cte.configurar") || (ctx.pode("cte.emitir") && acesso.cte) ? { rotulo: "Emitir CT-e", href: `${base}/cte`, icone: Route } : null,
    verAgenda ? { rotulo: "Pagamentos e prazos", href: `${base}/agenda`, icone: CalendarDays } : null,
    conversar ? { rotulo: "Falar com o contador", href: `${base}/mensagens`, icone: MessagesSquare } : null,
    advocacia && !ctx.equipe ? { rotulo: "Processos", href: `${base}/advocacia/processos`, icone: Scale } : null,
    fisio && ctx.pode("gestao.vender") ? { rotulo: "Painel da clínica", href: `${base}/fisioterapia`, icone: Activity } : null,
    hotel && ctx.pode("gestao.vender") ? { rotulo: "Painel do hotel", href: `${base}/hotel`, icone: BedDouble } : null,
  ]
    .filter((a) => a !== null)
    .slice(0, 7);

  const corEvento = { sucesso: "bg-sucesso-bg text-sucesso-fg", alerta: "bg-alerta-bg text-alerta-fg", perigo: "bg-perigo-bg text-perigo-fg", escuro: "bg-foreground text-background" };
  const mesComp = nomeMes(Number(comp.slice(5, 7)));
  const saldo = painelFin.data ? Number((painelFin.data as { saldo_disponivel?: number }).saldo_disponivel ?? 0) : null;
  const diasProxima = proxima ? diasAte(proxima.vencimento, hoje) : null;

  // Cartão da empresa: os números do mês, cada um só para quem pode ver
  const numeros: { rotulo: string; valor: React.ReactNode; detalhe?: React.ReactNode; href?: string; sensivel?: boolean }[] = [];
  if (temFaturamento)
    numeros.push({
      rotulo: `Faturamento de ${mesComp}`,
      valor: formatarMoeda(fatMes),
      detalhe: variacao != null ? `${variacao >= 0 ? "+" : ""}${variacao}% sobre o mês anterior` : "sem mês anterior para comparar",
      sensivel: true,
    });
  if (saldo != null) numeros.push({ rotulo: "Saldo disponível", valor: formatarMoeda(saldo), detalhe: "caixa e bancos no portal", href: `${base}/financeiro`, sensivel: true });
  if (previsaoVisivel)
    numeros.push({ rotulo: "Impostos previstos", valor: formatarMoeda(totalImpostos), detalhe: `a pagar em ${formatarCompetencia(previsao!.mesPagamento)}`, href: `${base}/calculos`, sensivel: true });
  if (verAgenda)
    numeros.push(
      proxima
        ? {
            rotulo: "Próximo pagamento",
            valor: proxima.valor != null ? formatarMoeda(proxima.valor) : "Valor na guia",
            detalhe: `${proxima.titulo} · ${diasProxima! < 0 ? "vencida" : diasProxima === 0 ? "vence hoje" : `vence ${formatarData(proxima.vencimento)}`}`,
            href: `${base}/agenda`,
            sensivel: proxima.valor != null,
          }
        : { rotulo: "Guias a pagar", valor: "Em dia", detalhe: "nenhuma guia em aberto", href: `${base}/agenda` },
    );
  if (r && r.total > 0)
    numeros.push({ rotulo: `Documentos de ${mesComp}`, valor: `${r.concluidos} de ${r.total}`, detalhe: r.total - r.concluidos > 0 ? `faltam ${r.total - r.concluidos}` : "completo", href: `${base}/pendencias` });
  const cartao = numeros.slice(0, 4);
  const colunas = { 1: "sm:grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-4" }[Math.max(1, cartao.length) as 1 | 2 | 3 | 4];

  return (
    <div className="space-y-6">
      {/* Cartão da empresa: identificação e os números do mês */}
      <section aria-label={`Resumo de ${nomeEmpresa}`} className="overflow-hidden rounded-2xl bg-primary text-primary-foreground [--cor-tarja:rgb(255_255_255/0.22)]">
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 pt-5 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <span className="hidden shrink-0 rounded-lg bg-white p-1.5 sm:block">
              <MarcaEmpresa
                nome={nomeEmpresa}
                logo={acesso.logo_path ? `/api/empresas/${empresaId}/logo?v=${encodeURIComponent(acesso.logo_atualizado_em ?? "1")}` : null}
                tamanho="md"
              />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-primary-foreground/75">
                {ctx.equipe ? "Empresa" : `Olá, ${primeiroNome}`} · {formatarDocumento(acesso.documento)}
              </p>
              <h1 className="truncate text-xl font-semibold tracking-tight text-primary-foreground sm:text-2xl">{nomeEmpresa}</h1>
              <p className="text-xs text-primary-foreground/75">
                {[REGIMES[acesso.regime_tributario ?? ""] ?? null, `competência de trabalho ${formatarCompetencia(comp)}`].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {cartao.some((c) => c.sensivel) ? <AlternarValores className="text-primary-foreground/85 hover:bg-primary-foreground/10" /> : null}
            {ctx.equipe ? (
              <Link
                href={`/escritorio/empresas/${empresaId}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary-foreground/30 px-2.5 text-xs font-medium transition-colors hover:bg-primary-foreground/10"
              >
                <Building2 className="size-4" aria-hidden /> Cadastro
              </Link>
            ) : null}
          </div>
        </div>
        {cartao.length ? (
          <dl className={cn("mt-5 grid grid-cols-2 gap-px border-t border-primary-foreground/15 bg-primary-foreground/15", colunas)}>
            {cartao.map((c) => {
              const corpo = (
                <>
                  <dt className="text-xs font-medium text-primary-foreground/75">{c.rotulo}</dt>
                  <dd className="mt-1">
                    <span className={cn("inline-block text-xl font-semibold leading-tight tracking-tight numero sm:text-[1.4rem]", c.sensivel && "valor-sensivel")}>{c.valor}</span>
                    {c.detalhe ? <span className="mt-1 block truncate text-xs text-primary-foreground/70">{c.detalhe}</span> : null}
                  </dd>
                </>
              );
              return c.href ? (
                <Link key={c.rotulo} href={c.href} className="block min-w-0 bg-primary px-5 py-4 transition-colors hover:bg-primary-hover sm:px-6">
                  {corpo}
                </Link>
              ) : (
                <div key={c.rotulo} className="min-w-0 bg-primary px-5 py-4 sm:px-6">
                  {corpo}
                </div>
              );
            })}
            {cartao.length % 2 ? <div aria-hidden className="bg-primary sm:hidden" /> : null}
          </dl>
        ) : (
          <div className="h-5" />
        )}
      </section>

      {atalhos.length ? (
        <nav aria-label="Atalhos" className="-mx-3 overflow-x-auto px-3 [contain:inline-size] sm:mx-0 sm:px-0 sm:[contain:none]">
          <ul className="flex min-w-max gap-2 sm:min-w-0 sm:flex-wrap">
            {atalhos.map((a) => (
              <li key={a.href}>
                <Link
                  href={a.href}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:border-input hover:bg-muted"
                >
                  <a.icone className="size-4 text-primary" aria-hidden />
                  {a.rotulo}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {vencendo.data?.length ? (
        <Alerta
          tom={vencendo.data.some((v) => situacaoVencimento(v.validade, hoje).tom === "perigo") ? "perigo" : "alerta"}
          titulo="Documentos vencendo"
          acao={
            <Button asChild variante="contorno" tamanho="sm">
              <Link href={`${base}/vencimentos`}>Ver vencimentos</Link>
            </Button>
          }
        >
          <ul className="space-y-0.5">
            {vencendo.data.slice(0, 3).map((v) => (
              <li key={v.id}>
                <span className="font-medium">{v.descricao}</span> · {situacaoVencimento(v.validade, hoje).rotulo.toLowerCase()} ({formatarData(v.validade)})
              </li>
            ))}
          </ul>
          {(vencendo.count ?? vencendo.data.length) > 3 ? (
            <p className="text-xs">
              e mais {(vencendo.count ?? vencendo.data.length) - 3} {(vencendo.count ?? vencendo.data.length) - 3 === 1 ? "documento" : "documentos"}
            </p>
          ) : null}
        </Alerta>
      ) : null}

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

        {verAgenda ? (
          <Secao titulo={proxima ? "Próximo pagamento" : "Pagamentos"} subtitulo="Guias publicadas pelo escritório" href={`${base}/agenda`} rotuloLink="Agenda">
            {proxima ? (
              <>
                <div>
                  <p className="truncate text-sm text-muted-foreground">{proxima.titulo}</p>
                  <p className="text-2xl font-semibold tracking-tight numero text-titulo">
                    <span className={cn(proxima.valor != null && "valor-sensivel")}>{proxima.valor != null ? formatarMoeda(proxima.valor) : "Valor na guia"}</span>
                  </p>
                  <p className={cn("text-sm", diasProxima! < 0 ? "font-medium text-perigo" : "text-muted-foreground")}>
                    {diasProxima! < 0 ? `Venceu em ${formatarData(proxima.vencimento)}` : diasProxima === 0 ? "Vence hoje" : `Vence em ${formatarData(proxima.vencimento)}`}
                  </p>
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button asChild tamanho="sm">
                    <Link href={`${base}/documentos/${proxima.id}`}>Ver guia</Link>
                  </Button>
                  <Button asChild tamanho="sm" variante="contorno">
                    <Link href={`${base}/agenda`}>Já paguei</Link>
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-lg font-semibold text-titulo">Tudo em dia</p>
                <p className="text-sm text-muted-foreground">Nenhuma guia a pagar agora. Quando o escritório publicar uma guia, ela aparece aqui.</p>
              </>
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

        {conversar ? (
          <Secao titulo="Falar com o escritório" subtitulo={aguardando.count ? `${aguardando.count} conversa(s) esperando você` : "Mensagens e solicitações"} href={`${base}/mensagens`} rotuloLink="Abrir conversas">
            {conversas.data?.length ? (
              <Linhas
                itens={conversas.data.map((c) => ({
                  rotulo: c.assunto,
                  detalhe: c.aguardando === (ctx.equipe ? "escritorio" : "cliente") ? "Esperando sua resposta" : formatarDataHora(c.ultima_mensagem_em),
                  valor: "",
                  href: `${base}/mensagens/${c.id}`,
                }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Nenhuma conversa em aberto.</p>
            )}
            {verSolicitacoes ? (
              <Link href={`${base}/solicitacoes`} className="mt-auto text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                {pedidos.count ? `${pedidos.count} solicitação(ões) em andamento` : "Solicitações"}
              </Link>
            ) : null}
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
