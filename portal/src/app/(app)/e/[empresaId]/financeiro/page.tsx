import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, ArrowRight, ClipboardCheck, FileUp, Minus, Plus, UserRound } from "lucide-react";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alerta } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { GraficoEntradasSaidas } from "@/components/relatorios/graficos";
import { PendenciasPainel, type Urgente } from "@/components/financeiro/pendencias-painel";
import { formatarData } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";
import { TIPOS_CONTA } from "@/lib/rotulos";
import { parametro } from "@/lib/busca";
import { AlternarValores } from "@/components/painel/ocultar-valores";
import { cn } from "@/lib/utils";
import { ExtratoFinanceiro, type LinhaExtrato } from "@/components/financeiro/extrato";
import { FILTROS_EXTRATO } from "@/lib/financeiro/extrato";
import { hojeISO, ultimoDiaDoMes } from "@/lib/competencia";
import { diasDaSemana } from "@/components/painel/blocos";

export const metadata: Metadata = { title: "Financeiro" };

const UUID = /^[0-9a-f-]{36}$/i;

type Faixa = { total: number; qtd: number };
type Titulos = Record<"vencido" | "hoje" | "d7" | "d30" | "futuro" | "total", Faixa>;
type Painel = {
  hoje: string;
  gerado_em: string;
  saldo_disponivel: number;
  saldo_selecionado: number;
  contas: { id: string; nome: string; tipo: string; disponivel: boolean; saldo: number; extrato_data: string | null; extrato_saldo: number | null; pendentes: number }[];
  titulos: { receber: Titulos; pagar: Titulos };
  realizado: { recebido_hoje: number; pago_hoje: number; recebido_mes: number; pago_mes: number; qtd_hoje: number };
  projecao: { hoje: number; d7: number | null; d30: number | null; primeiro_negativo: string | null; com_vencidos_d30: number };
  serie: { data: string; entradas: number; saidas: number; saldo: number; previsto: boolean }[];
  urgentes: Urgente[];
  clientes_atraso: { contraparte_id: string | null; nome: string; total: number; qtd: number; mais_antigo: string }[];
  pendencias: { sugeridos: number; aprovacoes: number; aprovacoes_total: number; conciliar: number; conciliar_total: number; sem_categoria: number };
};

/** Célula do quadro de compromissos: o valor e a quantidade, abrindo a lista já filtrada. */
function Celula({ rotulo, faixa, href, tom }: { rotulo: string; faixa: { total: number; qtd: number }; href: string; tom?: "perigo" | "sucesso" | "alerta" }) {
  const cor = faixa.total === 0 ? "text-muted-foreground" : tom === "perigo" ? "text-perigo" : tom === "sucesso" ? "text-sucesso" : tom === "alerta" ? "text-alerta-fg" : "text-titulo";
  return (
    <Link href={href} aria-label={`${rotulo}: ${formatarMoeda(faixa.total)}, ${faixa.qtd} título(s)`} className="group block rounded-md px-2 py-1.5 text-right transition-colors hover:bg-muted">
      <span className={cn("block font-semibold numero valor-sensivel", cor)}>{formatarMoeda(faixa.total)}</span>
      <span className="block text-xs text-muted-foreground">{faixa.qtd} título(s)</span>
    </Link>
  );
}

/**
 * Visão geral do financeiro: quanto dinheiro há agora, o que entra e sai hoje
 * e nos próximos dias, o que venceu, se o saldo aguenta os compromissos e o
 * que precisa de conferência. Cada número abre a lista já filtrada.
 */
export default async function VisaoFinanceira({ params, searchParams }: PageProps<"/e/[empresaId]/financeiro">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  const conta = UUID.test(parametro(sp, "conta")) ? parametro(sp, "conta") : "";
  const centro = UUID.test(parametro(sp, "centro")) ? parametro(sp, "centro") : "";
  const base = `/e/${empresaId}/financeiro`;
  const pagar = `${base}/pagar`;
  const receber = `${base}/receber`;
  const filtroCentro = centro ? `&centro=${centro}` : "";

  // Extrato: filtro rápido pelo endereço (?extrato=semana), "Este mês" quando não escolhido
  const extrato = FILTROS_EXTRATO.some(([v]) => v === parametro(sp, "extrato")) ? parametro(sp, "extrato") : "mes";
  const hojeLocal = hojeISO();
  const iniSemana = diasDaSemana(hojeLocal)[0].data;
  const fimSemana = diasDaSemana(hojeLocal)[6].data;
  const iniMes = `${hojeLocal.slice(0, 7)}-01`;
  const fimMes = ultimoDiaDoMes(iniMes);
  let consultaExtrato = ctx.supabase
    .from("lancamentos")
    .select(
      "id, tipo, descricao, data_competencia, data_vencimento, data_ultimo_pagamento, valor_previsto, valor_baixado, situacao, numero_documento, observacoes, parcela_numero, parcela_total, origem, categoria:categorias_financeiras(nome), contraparte:contrapartes(nome), conta:contas_financeiras(nome)",
    )
    .eq("empresa_id", empresaId)
    .eq("status_revisao", "confirmado")
    .neq("situacao", "cancelado");
  if (conta) consultaExtrato = consultaExtrato.eq("conta_financeira_id", conta);
  if (centro) consultaExtrato = consultaExtrato.eq("centro_custo_id", centro);
  const entre = (a: string, b: string) => `and(data_vencimento.gte.${a},data_vencimento.lte.${b}),and(data_ultimo_pagamento.gte.${a},data_ultimo_pagamento.lte.${b})`;
  if (extrato === "hoje") consultaExtrato = consultaExtrato.or(entre(hojeLocal, hojeLocal));
  else if (extrato === "semana") consultaExtrato = consultaExtrato.or(entre(iniSemana, fimSemana));
  else if (extrato === "mes") consultaExtrato = consultaExtrato.or(entre(iniMes, fimMes));
  else if (extrato === "vencidas") consultaExtrato = consultaExtrato.in("situacao", ["aberto", "parcial"]).lt("data_vencimento", hojeLocal);
  else if (extrato === "pagas") consultaExtrato = consultaExtrato.eq("situacao", "quitado");
  else consultaExtrato = consultaExtrato.eq("tipo", extrato).in("situacao", ["aberto", "parcial"]);
  consultaExtrato =
    extrato === "pagas" ? consultaExtrato.order("data_ultimo_pagamento", { ascending: false }) : extrato === "mes" || extrato === "semana" || extrato === "hoje" ? consultaExtrato.order("data_vencimento", { ascending: false }) : consultaExtrato.order("data_vencimento");

  const [painelR, { data: contasLista }, { data: centros }, extratoR] = await Promise.all([
    ctx.supabase.rpc("financeiro_painel", { p_empresa_id: empresaId, p_conta_id: conta || undefined, p_centro_custo_id: centro || undefined }),
    ctx.supabase.from("contas_financeiras").select("id, nome, saldo_inicial_data").eq("empresa_id", empresaId).eq("ativa", true).order("nome"),
    ctx.supabase.from("centros_custo").select("id, nome").eq("empresa_id", empresaId).eq("ativo", true).order("nome"),
    consultaExtrato.limit(12),
  ]);
  if (painelR.error || !painelR.data) return <Alerta tom="perigo">Não foi possível carregar o painel agora. Tente de novo em instantes.</Alerta>;
  const p = painelR.data as unknown as Painel;
  const r = p.titulos.receber;
  const g = p.titulos.pagar;
  const horario = new Date(p.gerado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const pend = p.pendencias;
  const conferir = pend.sugeridos + pend.aprovacoes + pend.conciliar + pend.sem_categoria;
  const contasDisponiveis = p.contas.filter((c) => c.disponivel || conta);
  const negativo = p.projecao.primeiro_negativo;
  // "Clientes em atraso" só com clientes do cadastro; o vencido sem cliente (balcão) vem à parte
  const clientesAtraso = p.clientes_atraso.filter((c) => c.contraparte_id);
  const semCliente = p.clientes_atraso.find((c) => !c.contraparte_id) ?? null;
  const nome = (x: unknown) => ((Array.isArray(x) ? x[0] : x) as { nome?: string } | null)?.nome ?? null;
  const linhasExtrato: LinhaExtrato[] = (extratoR.data ?? []).map((l) => ({
    id: l.id,
    tipo: l.tipo as "pagar" | "receber",
    descricao: l.descricao,
    contraparte: nome(l.contraparte),
    categoria: nome(l.categoria),
    conta: nome(l.conta),
    competencia: l.data_competencia,
    vencimento: l.data_vencimento,
    pagamento: l.data_ultimo_pagamento,
    previsto: Number(l.valor_previsto),
    baixado: Number(l.valor_baixado),
    situacao: l.situacao,
    parcela: l.parcela_total && l.parcela_total > 1 ? `${l.parcela_numero} de ${l.parcela_total}` : null,
    documento: l.numero_documento,
    observacoes: l.observacoes,
    origem: l.origem,
  }));
  const manter = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "extrato" && typeof v === "string" && v) as [string, string][]);
  const hrefFiltro = Object.fromEntries(
    FILTROS_EXTRATO.map(([v]) => {
      const q = new URLSearchParams(manter);
      if (v !== "mes") q.set("extrato", v);
      const s = q.toString();
      return [v, s ? `${base}?${s}#extrato` : `${base}#extrato`];
    }),
  );

  return (
    <>
      <CabecalhoPagina
        titulo="Financeiro"
        descricao={`Saldos em ${formatarData(p.hoje)} às ${horario}. Valores dos pagamentos, recebimentos e transferências registrados no portal.`}
        acoes={
          <>
            {ctx.pode("financeiro.editar") ? (
              <>
                <Button asChild variante="contorno" className="border-perigo/40">
                  <Link href={`${pagar}/novo`}>
                    <Minus className="text-perigo" /> Nova despesa
                  </Link>
                </Button>
                <Button asChild variante="contorno" className="border-sucesso/40">
                  <Link href={`${receber}/novo`}>
                    <Plus className="text-sucesso" /> Nova receita
                  </Link>
                </Button>
                <Button asChild variante="contorno">
                  <Link href={`${base}/caixa#operacoes`}>
                    <ArrowLeftRight /> Transferência
                  </Link>
                </Button>
              </>
            ) : null}
            {ctx.pode("financeiro.importar") ? (
              <Button asChild variante="contorno">
                <Link href={`${base}/importar`}>
                  <FileUp /> Importar extrato
                </Link>
              </Button>
            ) : null}
            <AlternarValores className="border border-input bg-card text-foreground hover:bg-muted" />
          </>
        }
      />

      <form className="mb-4 flex flex-wrap items-center gap-2" aria-label="Filtros do painel">
        <Select name="conta" defaultValue={conta} aria-label="Conta" className="w-auto min-w-48">
          <option value="">Todas as contas (saldo disponível)</option>
          {(contasLista ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </Select>
        {centros?.length ? (
          <Select name="centro" defaultValue={centro} aria-label="Centro de custo" className="w-auto min-w-48">
            <option value="">Todos os centros de custo</option>
            {centros.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Select>
        ) : null}
        <Button type="submit" variante="secundario" tamanho="sm">
          Aplicar
        </Button>
        {conta || centro ? (
          <Button asChild variante="fantasma" tamanho="sm">
            <Link href={base}>Limpar</Link>
          </Button>
        ) : null}
      </form>

      {/* Cartão de saldos: o dinheiro de agora, por conta, e para onde ele vai nos próximos 30 dias */}
      <section aria-label="Saldos" className="mb-5 grid overflow-hidden rounded-2xl bg-institucional text-institucional-texto [--cor-tarja:rgb(255_255_255/0.22)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="px-5 py-5 sm:px-6">
          <p className="text-xs font-medium text-institucional-texto/75">{conta ? "Saldo da conta agora" : "Dinheiro disponível agora"}</p>
          <p className={cn("mt-1 text-[2rem] font-semibold leading-none tracking-tight numero", p.saldo_selecionado < 0 && "text-[#ffd7d4]")}>
            <span className="valor-sensivel" data-testid="saldo-disponivel">
              {formatarMoeda(p.saldo_selecionado)}
            </span>
          </p>
          <ul className="mt-4 divide-y divide-institucional-texto/15 border-t border-institucional-texto/15 text-sm" aria-label="Saldo por conta">
            {contasDisponiveis.slice(0, 6).map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate">{c.nome}</span>
                  <span className="text-xs text-institucional-texto/70">
                    {TIPOS_CONTA[c.tipo]}
                    {c.pendentes ? ` · ${c.pendentes} a conciliar` : ""}
                    {c.extrato_data ? ` · extrato até ${formatarData(c.extrato_data)}` : ""}
                  </span>
                </span>
                <span className={cn("numero valor-sensivel shrink-0 whitespace-nowrap font-medium", c.saldo < 0 && "text-[#ffd7d4]")}>{formatarMoeda(c.saldo)}</span>
              </li>
            ))}
          </ul>
          <Link href={`${base}/caixa`} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-institucional-texto underline-offset-4 hover:underline">
            Caixa e bancos <ArrowRight className="size-4" />
          </Link>
        </div>
        <div className="border-t border-institucional-texto/15 px-5 py-5 sm:px-6 lg:border-l lg:border-t-0">
          <p className="text-xs font-medium text-institucional-texto/75">Saldo projetado em 30 dias</p>
          <p className={cn("mt-1 text-[2rem] font-semibold leading-none tracking-tight numero", (p.projecao.d30 ?? 0) < 0 && "text-[#ffd7d4]")}>
            <span className="valor-sensivel" data-testid="saldo-projetado">
              {formatarMoeda(p.projecao.d30 ?? p.projecao.hoje)}
            </span>
          </p>
          <p className="mt-1 text-xs text-institucional-texto/70">pelo que vence (sem os vencidos)</p>
          <dl className="mt-4 divide-y divide-institucional-texto/15 border-t border-institucional-texto/15 text-sm">
            {(
              [
                ["Fim de hoje (com o que vence hoje)", p.projecao.hoje],
                ["Em 7 dias", p.projecao.d7 ?? 0],
                ["Em 30 dias, se os vencidos forem pagos e recebidos", p.projecao.com_vencidos_d30],
              ] as const
            ).map(([rotulo, valor]) => (
              <div key={rotulo} className="flex justify-between gap-3 py-2">
                <dt className="text-institucional-texto/80">{rotulo}</dt>
                <dd className={cn("numero valor-sensivel shrink-0 whitespace-nowrap font-medium", valor < 0 && "text-[#ffd7d4]")}>{formatarMoeda(valor)}</dd>
              </div>
            ))}
          </dl>
          <p className={cn("mt-3 text-xs", negativo ? "font-semibold text-[#ffd7d4]" : "text-institucional-texto/75")}>
            {negativo
              ? `O saldo fica negativo em ${formatarData(negativo)}: antecipe recebimentos, renegocie pagamentos ou transfira de outra conta antes dessa data.`
              : "O saldo projetado cobre os compromissos dos próximos 30 dias."}
          </p>
        </div>
      </section>

      {/* Compromissos: a receber e a pagar lado a lado, por prazo */}
      <section aria-labelledby="compromissos" className="mb-5 rounded-2xl border border-border bg-card">
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
          <h2 id="compromissos" className="text-[0.95rem] font-semibold text-titulo">
            Compromissos
          </h2>
          <p className="text-xs text-muted-foreground">
            Recebido hoje <span className="numero valor-sensivel font-medium text-sucesso">{formatarMoeda(p.realizado.recebido_hoje)}</span> (no mês{" "}
            <span className="numero valor-sensivel">{formatarMoeda(p.realizado.recebido_mes)}</span>) · Pago hoje{" "}
            <span className="numero valor-sensivel font-medium text-titulo">{formatarMoeda(p.realizado.pago_hoje)}</span> (no mês <span className="numero valor-sensivel">{formatarMoeda(p.realizado.pago_mes)}</span>)
          </p>
        </header>
        <div className="overflow-x-auto px-2 py-1 sm:px-3">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
                <th scope="col" className="px-2 py-2 text-left font-semibold">
                  Prazo
                </th>
                <th scope="col" className="px-2 py-2 text-right font-semibold">
                  A receber
                </th>
                <th scope="col" className="px-2 py-2 text-right font-semibold">
                  A pagar
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <th scope="row" className="px-2 text-left font-medium text-perigo">
                  Vencidos
                </th>
                <td>
                  <Celula rotulo="Recebimentos vencidos" faixa={r.vencido} href={`${receber}?prazo=vencido&revisao=confirmado${filtroCentro}`} tom="perigo" />
                </td>
                <td>
                  <Celula rotulo="Pagamentos vencidos" faixa={g.vencido} href={`${pagar}?prazo=vencido&revisao=confirmado${filtroCentro}`} tom="perigo" />
                </td>
              </tr>
              <tr>
                <th scope="row" className="px-2 text-left font-medium text-titulo">
                  Hoje
                </th>
                <td>
                  <Celula rotulo="A receber hoje" faixa={r.hoje} href={`${receber}?prazo=hoje&revisao=confirmado${filtroCentro}`} tom="sucesso" />
                </td>
                <td>
                  <Celula rotulo="A pagar hoje" faixa={g.hoje} href={`${pagar}?prazo=hoje&revisao=confirmado${filtroCentro}`} tom="alerta" />
                </td>
              </tr>
              <tr>
                <th scope="row" className="px-2 text-left font-normal text-foreground">
                  Próximos 7 dias
                </th>
                <td>
                  <Celula rotulo="A receber nos próximos 7 dias" faixa={r.d7} href={`${receber}?prazo=proximos7&revisao=confirmado${filtroCentro}`} tom="sucesso" />
                </td>
                <td>
                  <Celula rotulo="A pagar nos próximos 7 dias" faixa={g.d7} href={`${pagar}?prazo=proximos7&revisao=confirmado${filtroCentro}`} tom="alerta" />
                </td>
              </tr>
              <tr>
                <th scope="row" className="px-2 text-left font-normal text-foreground">
                  Próximos 30 dias
                </th>
                <td>
                  <Celula rotulo="A receber nos próximos 30 dias" faixa={r.d30} href={`${receber}?prazo=proximos30&revisao=confirmado${filtroCentro}`} tom="sucesso" />
                </td>
                <td>
                  <Celula rotulo="A pagar nos próximos 30 dias" faixa={g.d30} href={`${pagar}?prazo=proximos30&revisao=confirmado${filtroCentro}`} tom="alerta" />
                </td>
              </tr>
              <tr>
                <th scope="row" className="px-2 text-left font-normal text-foreground">
                  Futuro (tudo a vencer)
                </th>
                <td>
                  <Celula rotulo="A receber no futuro" faixa={r.futuro} href={`${receber}?prazo=a_vencer&revisao=confirmado${filtroCentro}`} />
                </td>
                <td>
                  <Celula rotulo="A pagar no futuro" faixa={g.futuro} href={`${pagar}?prazo=a_vencer&revisao=confirmado${filtroCentro}`} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div className="mb-5">
        <GraficoEntradasSaidas pontos={p.serie} hoje={p.hoje} />
      </div>

      <ExtratoFinanceiro linhas={linhasExtrato} filtro={extrato} hrefFiltro={hrefFiltro} base={base} hoje={p.hoje} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Pagamentos e recebimentos urgentes</CardTitle>
            <CardDescription>Vencidos e o que vence nos próximos 3 dias. Pague, receba ou aprove daqui mesmo.</CardDescription>
          </CardHeader>
          <CardContent>
            <PendenciasPainel
              empresaId={empresaId}
              itens={p.urgentes.slice(0, 6)}
              hoje={p.hoje}
              permissoes={{ baixar: ctx.pode("financeiro.baixar"), aprovar: ctx.pode("financeiro.aprovar") }}
              contas={contasLista ?? []}
            />
            {p.urgentes.length > 6 ? (
              <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-sm" data-testid="ver-todos-urgentes">
                <span className="text-muted-foreground">Mostrando os 6 mais urgentes de {p.urgentes.length}.</span>
                {g.vencido.qtd || g.hoje.qtd ? (
                  <Link href={`${pagar}?prazo=vencido&revisao=confirmado${filtroCentro}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                    Ver todos a pagar <ArrowRight className="size-3.5" />
                  </Link>
                ) : null}
                {r.vencido.qtd || r.hoje.qtd ? (
                  <Link href={`${receber}?prazo=vencido&revisao=confirmado${filtroCentro}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                    Ver todos a receber <ArrowRight className="size-3.5" />
                  </Link>
                ) : null}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClipboardCheck className="size-5" /> Precisa de conferência
              </CardTitle>
              <CardDescription>{conferir ? "Resolva para os números ficarem completos." : "Nada pendente de conferência."}</CardDescription>
            </CardHeader>
            {conferir ? (
              <CardContent>
                <ul className="space-y-1.5 text-sm" data-testid="conferencia-painel">
                  {pend.aprovacoes ? (
                    <li>
                      <Link className="flex justify-between gap-2 hover:underline" href={`${pagar}?aprovacao=pendente&situacao=em_aberto`}>
                        <span>Pagamentos aguardando aprovação ({pend.aprovacoes})</span>
                        <span className="numero">{formatarMoeda(pend.aprovacoes_total)}</span>
                      </Link>
                    </li>
                  ) : null}
                  {pend.conciliar ? (
                    <li>
                      <Link className="flex justify-between gap-2 hover:underline" href={`/e/${empresaId}/conciliacao`}>
                        <span>Movimentos do banco a conciliar ({pend.conciliar})</span>
                        <span className="numero">{formatarMoeda(pend.conciliar_total)}</span>
                      </Link>
                    </li>
                  ) : null}
                  {pend.sugeridos ? (
                    <li>
                      <Link className="hover:underline" href={`${pagar}?revisao=sugerido&situacao=todos`}>
                        Lançamentos sugeridos a conferir ({pend.sugeridos})
                      </Link>
                    </li>
                  ) : null}
                  {pend.sem_categoria ? (
                    <li>
                      <Link className="hover:underline" href={`${pagar}?revisao=sugerido&situacao=todos`}>
                        Sem categoria ({pend.sem_categoria})
                      </Link>
                    </li>
                  ) : null}
                </ul>
              </CardContent>
            ) : null}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserRound className="size-5" /> Clientes em atraso
              </CardTitle>
            </CardHeader>
            <CardContent>
              {clientesAtraso.length ? (
                <ul className="divide-y divide-border text-sm" data-testid="clientes-atraso">
                  {clientesAtraso.map((c) => (
                    <li key={c.contraparte_id ?? "sem"} className="flex items-center justify-between gap-2 py-1.5">
                      {c.contraparte_id ? (
                        <Link href={`${receber}/contraparte/${c.contraparte_id}`} className="min-w-0 truncate hover:underline">
                          {c.nome}
                        </Link>
                      ) : (
                        <span className="min-w-0 truncate">{c.nome}</span>
                      )}
                      <span className="shrink-0 text-right">
                        <span className="block numero font-medium text-perigo">{formatarMoeda(c.total)}</span>
                        <span className="text-xs text-muted-foreground">desde {formatarData(c.mais_antigo)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhum cliente com recebimento vencido.</p>
              )}
              {semCliente ? (
                <p className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
                  E mais{" "}
                  <Link href={`${receber}?prazo=vencido&revisao=confirmado`} className="numero font-medium text-perigo hover:underline">
                    {formatarMoeda(semCliente.total)}
                  </Link>{" "}
                  vencidos sem cliente no cadastro (vendas de balcão e outros).
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
