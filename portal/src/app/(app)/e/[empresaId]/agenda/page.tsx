import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, FileBarChart, FileText } from "lucide-react";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina, Indicador } from "@/components/ui/pagina";
import { Alerta, EstadoVazio } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BotaoPaguei, DesfazerPagamento } from "@/components/agenda/paguei";
import { calcularPrevisao, type DadosPrevisao } from "@/lib/calculos/previsao";
import { competenciaAtual, hojeISO, lerCompetencia, somarMeses, ultimoDiaDoMes } from "@/lib/competencia";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarCompetencia, formatarData } from "@/lib/formatos";
import { parametro } from "@/lib/busca";
import { BotaoCompartilhar } from "@/components/agenda/compartilhar";
import { cn } from "@/lib/utils";
import { EstimativaGuia } from "@/components/guias/estimativa";
import { BotaoPedirGuiaAtualizada } from "@/components/guias/acoes-guia";
import { estimarAtualizacao, guiaFederal, mesesSelicNecessarios, tipoDaGuia, type Estimativa } from "@/lib/guias/atualizacao";
import { selicDosMeses } from "@/lib/guias/selic";
import { extrairCodigosGuia } from "@/lib/guias/codigos";
import { BotaoCopiarCodigo } from "@/components/guias/copiar-codigo";

export const metadata: Metadata = { title: "Agenda de pagamentos" };

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function diaSemana(data: string) {
  return DIAS[new Date(`${data}T12:00:00Z`).getUTCDay()];
}

interface Guia {
  id: string;
  titulo: string;
  competencia: string;
  vencimento: string;
  valor: number | null;
  pagamento: { pago_em: string; valor_pago: number | null; comprovante_documento_id: string | null } | null;
}

export default async function AgendaPagamentos({ params, searchParams }: PageProps<"/e/[empresaId]/agenda">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("documentos.ver")) return <Alerta tom="alerta">Seu acesso não inclui os documentos desta empresa.</Alerta>;
  const hoje = hojeISO();
  const mes = lerCompetencia(parametro(sp, "mes")) ?? competenciaAtual();
  const fimMes = ultimoDiaDoMes(mes);
  const base = `/e/${empresaId}`;
  const podePagar = ctx.pode("documentos.enviar");

  const filtro = parametro(sp, "situacao", ["a_vencer", "vencidas", "pagas"]);
  const [guiasRes, itensRes, previsaoRes, conferidasRes, trocasRes] = await Promise.all([
    ctx.supabase
      .from("documentos")
      .select("id, titulo, nome_original, competencia, vencimento, valor, texto:extracao->>texto, pagamento:guia_pagamentos!guia_pagamentos_guia_fk(pago_em, valor_pago, comprovante_documento_id)")
      .eq("empresa_id", empresaId)
      .eq("direcao", "escritorio")
      .eq("categoria_codigo", "esc_guia")
      .not("publicado_em", "is", null)
      .is("excluido_em", null)
      .not("vencimento", "is", null)
      .gte("vencimento", somarMeses(mes, -6))
      .lte("vencimento", fimMes)
      .order("vencimento"),
    podePagar
      ? ctx.supabase
          .from("checklist_itens")
          .select("id, competencia")
          .eq("empresa_id", empresaId)
          .eq("categoria_codigo", "guia_imposto")
          .in("status", ["pendente", "correcao"])
      : Promise.resolve({ data: [] }),
    ctx.pode("calculos.ver")
      ? ctx.supabase.rpc("dados_previsao_impostos", { p_empresa_id: empresaId, p_competencia: somarMeses(mes, -1) })
      : Promise.resolve({ data: null }),
    // Pagamentos já conferidos pelo escritório (a tarefa de pagamento concluída)
    ctx.supabase.rpc("guias_conferencia", { p_empresa_id: empresaId }),
    // Guias vencidas trocadas pela guia atualizada
    ctx.supabase.from("guia_substituicoes").select("guia_antiga_id, guia_nova_id").eq("empresa_id", empresaId),
  ]);
  const substituidas = new Set((trocasRes.data ?? []).map((t) => t.guia_antiga_id));
  const atualizadas = new Set((trocasRes.data ?? []).map((t) => t.guia_nova_id));
  const conferidas = new Map((conferidasRes.data ?? []).map((c: { guia_id: string; conferido_em: string }) => [c.guia_id, c.conferido_em]));
  const solicitar = ctx.pode("mensagens.usar");

  // Código de barras e Pix, só quando o arquivo da guia traz o código (e ele confere)
  const codigos = new Map((guiasRes.data ?? []).map((g) => [g.id, extrairCodigosGuia((g as { texto?: string | null }).texto)]));
  const guias: Guia[] = (guiasRes.data ?? []).filter((g) => !substituidas.has(g.id)).map((g) => {
    const pg = (Array.isArray(g.pagamento) ? g.pagamento[0] : g.pagamento) as Guia["pagamento"] | undefined;
    return {
      id: g.id,
      titulo: g.titulo ?? g.nome_original,
      competencia: g.competencia,
      vencimento: g.vencimento as string,
      valor: g.valor == null ? null : Number(g.valor),
      pagamento: pg ? { ...pg, valor_pago: pg.valor_pago == null ? null : Number(pg.valor_pago) } : null,
    };
  });
  // Guias vencidas sem pagamento: valor atualizado (estimativa) para pagar hoje
  const vencidasAbertas = guias.filter((g) => !g.pagamento && g.vencimento < hoje);
  const selic = await selicDosMeses(
    vencidasAbertas.filter((g) => guiaFederal(tipoDaGuia(g.titulo))).flatMap((g) => mesesSelicNecessarios(g.vencimento, hoje)),
    hoje,
  );
  const estimativas = new Map<string, Estimativa>(
    vencidasAbertas.map((g) => [g.id, estimarAtualizacao({ titulo: g.titulo, principal: g.valor, vencimento: g.vencimento, pagamento: hoje, selic })]),
  );
  const itemPorComp = new Map((itensRes.data ?? []).map((i) => [String(i.competencia).slice(0, 7), i.id]));
  const doMesTodas = guias.filter((g) => g.vencimento >= mes);
  const doMes = doMesTodas.filter((g) =>
    filtro === "pagas" ? Boolean(g.pagamento) : filtro === "vencidas" ? !g.pagamento && g.vencimento < hoje : filtro === "a_vencer" ? !g.pagamento && g.vencimento >= hoje : true,
  );
  const atrasadas = guias.filter((g) => g.vencimento < mes && !g.pagamento);
  const vencidasNoMes = doMes.filter((g) => !g.pagamento && g.vencimento < hoje);
  const soma = (l: Guia[]) => l.reduce((s, g) => s.plus(dec(g.valor ?? 0)), dec(0));
  const pagas = doMes.filter((g) => g.pagamento);
  const aPagar = doMes.filter((g) => !g.pagamento);

  // Previsão (estimativa) dos impostos que ainda não têm guia publicada
  const previsao = previsaoRes.data ? calcularPrevisao(previsaoRes.data as unknown as DadosPrevisao) : null;
  const previstos =
    previsao && previsao.situacao === "ok" && (ctx.equipe || previsao.checklist.faltantes.length === 0)
      ? previsao.linhas.filter((l) => l.grupo === "pagar" && !l.valorGuia && !l.chave.startsWith("ajuste:") && l.valor.gt(0))
      : [];

  const porDia = new Map<string, Guia[]>();
  for (const g of doMes) porDia.set(g.vencimento, [...(porDia.get(g.vencimento) ?? []), g]);

  const linkMes = (c: string) => `${base}/agenda?mes=${c.slice(0, 7)}`;

  // Pagamento informado (pelo cliente) × conferido (pelo escritório): copiar ou anexar não confirma sozinho
  const situacao = (g: Guia) => {
    if (g.pagamento && conferidas.has(g.id)) return <Badge variante="sucesso">Pagamento confirmado</Badge>;
    if (g.pagamento) return <Badge variante="info">Pago em {formatarData(g.pagamento.pago_em)} · em conferência</Badge>;
    if (g.vencimento < hoje) return <Badge variante="perigo">Vencida</Badge>;
    if (g.vencimento === hoje) return <Badge variante="alerta">Vence hoje</Badge>;
    return <Badge variante="info">A vencer</Badge>;
  };

  const linhaGuia = (g: Guia) => (
    <li key={g.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <Link href={`${base}/documentos/${g.id}`} className="font-medium hover:underline">
          {g.titulo}
        </Link>
        <span className="block text-xs text-muted-foreground">
          Competência {formatarCompetencia(g.competencia)} · vence {formatarData(g.vencimento)}
          {g.pagamento?.comprovante_documento_id ? " · comprovante enviado" : g.pagamento ? " · sem comprovante" : ""}
          {atualizadas.has(g.id) ? " · guia atualizada pelo escritório" : ""}
        </span>
        {estimativas.has(g.id) ? (
          <div className="mt-1.5 max-w-md">
            <EstimativaGuia estimativa={estimativas.get(g.id)!} compacta />
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="numero font-semibold">{g.valor != null ? formatarMoeda(g.valor) : "—"}</span>
        {situacao(g)}
        <Button asChild variante="contorno" tamanho="sm">
          <Link href={`${base}/documentos/${g.id}`}>
            <FileText /> Guia
          </Link>
        </Button>
        {podePagar && !g.pagamento ? (
          <BotaoPaguei
            empresaId={empresaId}
            guia={{ id: g.id, titulo: g.titulo, competencia: g.competencia, vencimento: g.vencimento, valor: g.valor }}
            itemComprovanteId={itemPorComp.get(g.competencia.slice(0, 7)) ?? null}
          />
        ) : null}
        {podePagar && g.pagamento && !conferidas.has(g.id) ? <DesfazerPagamento empresaId={empresaId} guiaId={g.id} /> : null}
        <BotaoCompartilhar titulo={g.titulo} caminho={`${base}/documentos/${g.id}`} />
        {!g.pagamento && g.vencimento >= hoje && codigos.get(g.id)?.linhaDigitavel ? <BotaoCopiarCodigo codigo={codigos.get(g.id)!.linhaDigitavel!} rotulo="Copiar código de barras" /> : null}
        {!g.pagamento && g.vencimento >= hoje && codigos.get(g.id)?.pix ? <BotaoCopiarCodigo codigo={codigos.get(g.id)!.pix!} rotulo="Copiar Pix" /> : null}
        {solicitar && !g.pagamento && g.vencimento < hoje ? <BotaoPedirGuiaAtualizada empresaId={empresaId} guiaId={g.id} /> : null}
        {solicitar ? (
          <Button asChild variante="fantasma" tamanho="sm">
            <Link
              href={`${base}/mensagens?nova=1&setor=fiscal&assunto=${encodeURIComponent(`Dúvida sobre a guia ${g.titulo}`)}&contexto=${encodeURIComponent(`Guia ${g.titulo}, competência ${formatarCompetencia(g.competencia)}, vencimento ${formatarData(g.vencimento)}${g.valor != null ? `, ${formatarMoeda(g.valor)}` : ""}`)}`}
            >
              Tenho uma dúvida
            </Link>
          </Button>
        ) : null}
      </div>
    </li>
  );

  return (
    <>
      <CabecalhoPagina
        titulo="Agenda de pagamentos"
        descricao="Central de impostos: as guias do mês publicadas pelo escritório, com competência, vencimento e valor. Depois de pagar, toque em Paguei e anexe o comprovante; o escritório confere e a guia passa a “Pagamento confirmado”."
        acoes={
          <div className="flex flex-wrap items-center gap-1">
            <Button asChild variante="contorno" tamanho="icone" aria-label="Mês anterior">
              <Link href={linkMes(somarMeses(mes, -1))}>
                <ChevronLeft />
              </Link>
            </Button>
            <span className="min-w-36 text-center text-sm font-semibold sm:min-w-40">
              {formatarCompetencia(mes, true).charAt(0).toUpperCase() + formatarCompetencia(mes, true).slice(1)}
            </span>
            <Button asChild variante="contorno" tamanho="icone" aria-label="Próximo mês">
              <Link href={linkMes(somarMeses(mes, 1))}>
                <ChevronRight />
              </Link>
            </Button>
            <Button asChild variante="contorno" className="ml-2">
              <Link href={`${base}/relatorio-pagamentos?relatorio=guias`}>
                <FileBarChart /> Relatório
              </Link>
            </Button>
          </div>
        }
      />

      <nav aria-label="Situação das guias" className="-mx-3 mb-4 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-1.5">
          {(
            [
              ["", "Todas", doMesTodas.length],
              ["a_vencer", "A vencer", doMesTodas.filter((g) => !g.pagamento && g.vencimento >= hoje).length],
              ["vencidas", "Vencidas", doMesTodas.filter((g) => !g.pagamento && g.vencimento < hoje).length],
              ["pagas", "Pagas", doMesTodas.filter((g) => g.pagamento).length],
            ] as const
          ).map(([v, rotulo, n]) => (
            <li key={rotulo}>
              <Link
                href={`${base}/agenda?mes=${mes.slice(0, 7)}${v ? `&situacao=${v}` : ""}`}
                aria-current={(filtro || "") === v ? "true" : undefined}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px]",
                  (filtro || "") === v ? "border-primary bg-secondary font-medium text-secondary-foreground" : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {rotulo} <span className="numero text-xs font-semibold text-foreground">{n}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {atrasadas.length ? (
        <Card className="mb-4 border-perigo/40">
          <CardHeader>
            <CardTitle>Guias de meses anteriores sem pagamento informado</CardTitle>
            <CardDescription>Se já pagou, toque em Paguei. Se não, fale com o escritório sobre juros e multa.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">{atrasadas.map(linhaGuia)}</ul>
          </CardContent>
        </Card>
      ) : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-3 [&>*]:min-w-0">
        <Indicador rotulo={`Guias de ${formatarCompetencia(mes, true)}`} valor={formatarMoeda(soma(doMes))} detalhe={`${doMes.length} guia(s)`} />
        <Indicador rotulo="Pagas" valor={formatarMoeda(soma(pagas))} detalhe={`${pagas.length} guia(s)`} tom="sucesso" />
        <Indicador
          rotulo="A pagar"
          valor={formatarMoeda(soma(aPagar))}
          detalhe={vencidasNoMes.length ? `${vencidasNoMes.length} vencida(s)` : `${aPagar.length} guia(s)`}
          tom={vencidasNoMes.length ? "perigo" : aPagar.length ? "alerta" : "neutro"}
        />
      </div>

      {doMes.length ? (
        <Card>
          <CardContent className="pt-2">
            <ol className="divide-y divide-border">
              {[...porDia.entries()].map(([dia, lista]) => (
                <li key={dia} className="py-2">
                  <p className={`text-sm font-semibold ${dia === hoje ? "text-primary" : "text-titulo"}`}>
                    {formatarData(dia)} <span className="font-normal text-muted-foreground">({diaSemana(dia)})</span>
                    {dia === hoje ? <span className="ml-2 text-xs font-medium">hoje</span> : null}
                  </p>
                  <ul className="divide-y divide-border">{lista.map(linhaGuia)}</ul>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      ) : (
        <EstadoVazio
          icone={CalendarDays}
          titulo={`Nenhuma guia com vencimento em ${formatarCompetencia(mes, true)}`}
          descricao="As guias aparecem aqui assim que o escritório publicá-las em Meus documentos."
        />
      )}

      {previstos.length && previsao ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Ainda sem guia: previsão (estimativa)</CardTitle>
            <CardDescription>
              Impostos de {formatarCompetencia(previsao.competencia, true)} que vencem em {formatarCompetencia(previsao.mesPagamento, true)}, calculados pelo portal. A guia
              oficial será publicada pelo escritório.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border text-sm">
              {previstos.map((l) => (
                <li key={l.chave} className="flex justify-between gap-3 py-2">
                  <span>
                    {l.tributo}
                    <span className="block text-xs text-muted-foreground">{l.vencimento ? `vence ${formatarData(l.vencimento)}` : "vencimento conforme a guia"}</span>
                  </span>
                  <span className="numero">~ {formatarMoeda(l.valor)}</span>
                </li>
              ))}
            </ul>
            <Link href={`${base}/calculos?competencia=${previsao.competencia.slice(0, 7)}`} className="mt-2 inline-block text-sm text-primary hover:underline">
              Ver a previsão completa
            </Link>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
