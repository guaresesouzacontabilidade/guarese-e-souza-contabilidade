import type { Metadata } from "next";
import Link from "next/link";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { competenciaAtual, hojeISO, somarDias, somarMeses } from "@/lib/competencia";
import { formatarCompetencia, formatarData, formatarDataHora } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";
import type { DadosPrevisao } from "@/lib/calculos/previsao";
import { calcularLimiteSimples } from "@/lib/calculos/limite-simples";
import { SIMPLES } from "@/lib/calculos/tabelas";
import { situacaoVencimento } from "@/lib/vencimentos/rotulos";
import { REGIMES } from "@/lib/rotulos";
import { cn } from "@/lib/utils";
import { LinkDuvida } from "@/components/mensagens/link-duvida";
import type { Departamento } from "@/lib/mensagens/departamentos";

const SETOR_AREA: Record<string, Departamento> = {
  "Saúde financeira": "financeiro",
  "Situação fiscal (guias)": "fiscal",
  "Documentos do mês": "contabil",
  Contabilidade: "contabil",
  "Departamento pessoal": "pessoal",
};

export const metadata: Metadata = { title: "Minha empresa" };

type Situacao = "ok" | "atencao" | "perigo" | "sem_dados";
interface Area {
  area: string;
  situacao: Situacao;
  resumo: string;
  fonte: string;
  atualizado: string | null;
  acao?: { rotulo: string; href: string };
}
const SELO: Record<Situacao, [string, string]> = {
  ok: ["Em dia", "bg-sucesso-bg text-sucesso-fg"],
  atencao: ["Atenção", "bg-alerta-bg text-alerta-fg"],
  perigo: ["Pendente", "bg-perigo-bg text-perigo-fg"],
  sem_dados: ["Sem dados suficientes", "bg-muted text-muted-foreground"],
};

/**
 * Minha empresa: a situação de cada área (financeira, fiscal, documental,
 * contábil e trabalhista), as certidões, o certificado digital e as licenças,
 * e o limite do Simples para quem é do Simples. Cada linha diz de onde vem o
 * dado, quando foi atualizado e o que fazer; sem dado, diz "Sem dados
 * suficientes" em vez de supor que está tudo bem.
 */
export default async function MinhaEmpresa({ params }: PageProps<"/e/[empresaId]/minha-empresa">) {
  const { empresaId } = await params;
  const ctx = await obterContextoEmpresa(empresaId);
  const base = `/e/${empresaId}`;
  const hoje = hojeISO();
  const comp = somarMeses(competenciaAtual(), -1);
  const verDocs = ctx.pode("documentos.ver");
  const verFin = ctx.pode("financeiro.ver") && !ctx.acesso.ferramentas_desligadas.includes("financeiro");
  const verCalc = ctx.pode("calculos.ver");
  const agora = new Date().toISOString();

  const [fin, guiasVencidas, resumo, competencia, vencimentos, dados, guiasPessoal, funcionarios] = await Promise.all([
    verFin ? ctx.supabase.rpc("financeiro_painel", { p_empresa_id: empresaId }) : Promise.resolve({ data: null }),
    verDocs
      ? ctx.supabase
          .from("documentos")
          .select("id, pagamento:guia_pagamentos!guia_pagamentos_guia_fk(pago_em)")
          .eq("empresa_id", empresaId)
          .eq("direcao", "escritorio")
          .eq("categoria_codigo", "esc_guia")
          .not("publicado_em", "is", null)
          .is("excluido_em", null)
          .lt("vencimento", hoje)
          .gte("vencimento", somarDias(hoje, -180))
      : Promise.resolve({ data: null }),
    verDocs ? ctx.supabase.rpc("resumo_checklist", { p_empresa_id: empresaId, p_competencia: comp }) : Promise.resolve({ data: null }),
    ctx.supabase.from("competencias").select("status, updated_at").eq("empresa_id", empresaId).eq("competencia", comp).maybeSingle(),
    verDocs ? ctx.supabase.from("vencimentos").select("id, tipo, descricao, validade, updated_at").eq("empresa_id", empresaId).eq("situacao", "ativo").order("validade") : Promise.resolve({ data: null }),
    verCalc ? ctx.supabase.rpc("dados_previsao_impostos", { p_empresa_id: empresaId, p_competencia: comp }) : Promise.resolve({ data: null }),
    // Encargos da folha: guias do FGTS e do INSS (DCTFWeb/GPS) dos últimos meses
    verDocs
      ? ctx.supabase
          .from("documentos")
          .select("id, titulo, nome_original, competencia, vencimento, valor, created_at, pagamento:guia_pagamentos!guia_pagamentos_guia_fk(pago_em)")
          .eq("empresa_id", empresaId)
          .eq("direcao", "escritorio")
          .eq("categoria_codigo", "esc_guia")
          .not("publicado_em", "is", null)
          .is("excluido_em", null)
          .gte("vencimento", somarDias(hoje, -75))
          .order("vencimento", { ascending: false })
      : Promise.resolve({ data: null }),
    ctx.pode("escalas.gerenciar") || ctx.pode("rh.gerenciar")
      ? ctx.supabase.from("escala_funcionarios").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).eq("ativo", true)
      : Promise.resolve({ count: null }),
  ]);

  const areas: Area[] = [];
  // Financeira
  const f = fin.data as { saldo_disponivel?: number; gerado_em?: string; contas?: unknown[]; titulos?: { pagar?: { vencido?: { qtd: number; total: number } } } } | null;
  if (f && (f.contas ?? []).length) {
    const venc = f.titulos?.pagar?.vencido ?? { qtd: 0, total: 0 };
    areas.push({
      area: "Saúde financeira",
      situacao: venc.qtd ? "perigo" : Number(f.saldo_disponivel ?? 0) < 0 ? "atencao" : "ok",
      resumo: `Saldo de ${formatarMoeda(Number(f.saldo_disponivel ?? 0))}${venc.qtd ? `; ${venc.qtd} conta(s) a pagar vencida(s), ${formatarMoeda(venc.total)}` : "; nenhuma conta a pagar vencida"}.`,
      fonte: "Financeiro do portal (contas e lançamentos registrados)",
      atualizado: f.gerado_em ?? agora,
      acao: venc.qtd ? { rotulo: "Ver contas vencidas", href: `${base}/financeiro/pagar?prazo=vencido&revisao=confirmado` } : { rotulo: "Abrir o financeiro", href: `${base}/financeiro` },
    });
  } else {
    areas.push({ area: "Saúde financeira", situacao: "sem_dados", resumo: verFin ? "Nenhuma conta bancária ou caixa cadastrado no portal." : "Seu acesso não inclui o financeiro.", fonte: "Financeiro do portal", atualizado: null, acao: verFin ? { rotulo: "Cadastrar contas", href: `${base}/financeiro/caixa` } : undefined });
  }
  // Fiscal
  if (guiasVencidas.data) {
    const abertas = guiasVencidas.data.filter((g) => !(Array.isArray(g.pagamento) ? g.pagamento.length : g.pagamento)).length;
    areas.push({
      area: "Situação fiscal (guias)",
      situacao: abertas ? "perigo" : "ok",
      resumo: abertas ? `${abertas} guia(s) vencida(s) sem pagamento informado nos últimos 6 meses.` : "Nenhuma guia vencida sem pagamento informado nos últimos 6 meses.",
      fonte: "Guias publicadas pelo escritório e pagamentos informados",
      atualizado: agora,
      acao: { rotulo: abertas ? "Ver guias vencidas" : "Central de impostos", href: `${base}/agenda${abertas ? "?situacao=vencidas" : ""}` },
    });
  }
  // Documental
  const r = resumo.data as { total: number; concluidos: number; atrasados: number } | null;
  areas.push(
    r && r.total
      ? {
          area: "Documentos do mês",
          situacao: r.atrasados ? "perigo" : r.concluidos < r.total ? "atencao" : "ok",
          resumo: `${r.concluidos} de ${r.total} documentos de ${formatarCompetencia(comp)} entregues${r.atrasados ? `; ${r.atrasados} atrasado(s)` : ""}.`,
          fonte: "Pendências do mês (conferência do escritório)",
          atualizado: agora,
          acao: { rotulo: r.concluidos < r.total ? "Enviar documentos" : "Ver pendências", href: `${base}/pendencias` },
        }
      : { area: "Documentos do mês", situacao: "sem_dados", resumo: `O checklist de ${formatarCompetencia(comp)} ainda não foi gerado pelo escritório.`, fonte: "Pendências do mês", atualizado: null },
  );
  // Contábil
  const st = competencia.data?.status as string | undefined;
  areas.push(
    st
      ? {
          area: "Contabilidade",
          situacao: st === "fechada" ? "ok" : "atencao",
          resumo: st === "fechada" ? `O mês ${formatarCompetencia(comp)} está fechado pelo escritório.` : `O fechamento de ${formatarCompetencia(comp)} está ${st === "em_fechamento" ? "em andamento" : "aberto"}.`,
          fonte: "Fechamento do mês feito pelo escritório",
          atualizado: competencia.data?.updated_at ?? null,
        }
      : { area: "Contabilidade", situacao: "sem_dados", resumo: `Sem informação do fechamento de ${formatarCompetencia(comp)}.`, fonte: "Fechamento do mês", atualizado: null },
  );
  // Trabalhista: os encargos da folha pelas guias do FGTS e do INSS publicadas (a folha em si fica com o escritório)
  {
    const pessoal = (guiasPessoal.data ?? []).filter((g) => /FGTS|DCTFWEB|PREVIDENCI|INSS|\bGPS\b/i.test(g.titulo ?? g.nome_original));
    const pago = (g: (typeof pessoal)[number]) => Boolean(Array.isArray(g.pagamento) ? g.pagamento.length : g.pagamento);
    const vencidas = pessoal.filter((g) => !pago(g) && g.vencimento && g.vencimento < hoje);
    const abertas = pessoal.filter((g) => !pago(g) && g.vencimento && g.vencimento >= hoje);
    const qtdFunc = (funcionarios as { count: number | null }).count;
    const func = qtdFunc != null ? ` ${qtdFunc} funcionário(s) ativo(s) cadastrado(s) no portal.` : "";
    const nomeGuia = (g: (typeof pessoal)[number]) => `${(g.titulo ?? g.nome_original).replace(/\s+—\s+\d{2}\/\d{4}$/, "")} ${formatarCompetencia(g.competencia)}`;
    areas.push(
      pessoal.length
        ? {
            area: "Departamento pessoal",
            situacao: vencidas.length ? "perigo" : abertas.length ? "atencao" : "ok",
            resumo: vencidas.length
              ? `${vencidas.map(nomeGuia).join(", ")} vencida(s) sem pagamento informado.${func}`
              : abertas.length
                ? `A pagar: ${abertas.map((g) => `${nomeGuia(g)} (vence ${formatarData(g.vencimento)}${g.valor != null ? `, ${formatarMoeda(Number(g.valor))}` : ""})`).join("; ")}.${func}`
                : `FGTS e INSS dos últimos meses com pagamento informado.${func}`,
            fonte: "Guias do FGTS e do INSS publicadas pelo escritório e pagamentos informados (a folha é calculada pelo escritório)",
            atualizado: pessoal.map((g) => g.created_at).sort().at(-1) ?? null,
            acao: { rotulo: vencidas.length ? "Ver guias vencidas" : "Central de impostos", href: `${base}/agenda${vencidas.length ? "?situacao=vencidas" : ""}` },
          }
        : {
            area: "Departamento pessoal",
            situacao: "sem_dados",
            resumo: `Sem guias do FGTS ou do INSS publicadas no portal nos últimos meses. Se a empresa tem funcionários, o escritório publica as guias aqui.${func}`,
            fonte: "Guias publicadas pelo escritório",
            atualizado: null,
            acao: ctx.pode("mensagens.usar") ? { rotulo: "Perguntar ao escritório", href: `${base}/mensagens?nova=1&setor=pessoal&assunto=${encodeURIComponent("Situação do departamento pessoal")}` } : undefined,
          },
    );
  }

  // Limite do Simples (estimativa pelo faturamento das notas ou informado)
  const d = dados.data as unknown as DadosPrevisao | null;
  const simples = ctx.acesso.regime_tributario === "simples_nacional";
  let limite: ReturnType<typeof calcularLimiteSimples> | null = null;
  if (simples && d) limite = calcularLimiteSimples(d, comp);
  const teto = Number(SIMPLES.limite);
  const sub = Number(SIMPLES.sublimite);
  const venc = vencimentos.data ?? [];

  return (
    <>
      <CabecalhoPagina titulo="Minha empresa" descricao={`${REGIMES[ctx.acesso.regime_tributario ?? ""] ?? "Regime não informado"} · competência de trabalho ${formatarCompetencia(comp)}`} />
      <section aria-label="Situação por área" className="mb-5 divide-y divide-border rounded-2xl border border-border bg-card">
        {areas.map((a) => (
          <div key={a.area} className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4 sm:px-5" data-testid="area-minha-empresa">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[0.95rem] font-semibold text-titulo">{a.area}</h2>
                <span className={cn("inline-flex h-6 items-center rounded-md px-2 text-[11px] font-medium", SELO[a.situacao][1])}>{SELO[a.situacao][0]}</span>
              </div>
              <p className={cn("mt-1 text-sm", a.area === "Saúde financeira" && a.situacao !== "sem_dados" && "valor-sensivel")}>{a.resumo}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Fonte: {a.fonte}
                {a.atualizado ? ` · atualizado em ${formatarDataHora(a.atualizado)}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
              {a.acao ? (
                <Link href={a.acao.href} className="inline-flex h-9 w-fit shrink-0 items-center rounded-lg border border-input px-3 text-sm font-medium hover:border-primary hover:text-primary">
                  {a.acao.rotulo}
                </Link>
              ) : null}
              {ctx.pode("mensagens.usar") ? (
                <LinkDuvida
                  base={base}
                  setor={SETOR_AREA[a.area] ?? "geral"}
                  assunto={`Dúvida: ${a.area}`}
                  contexto={`${a.area}: ${a.resumo}`}
                  className="inline-flex min-h-8 items-center gap-1.5 text-xs text-primary underline-offset-2 hover:underline"
                />
              ) : null}
            </div>
          </div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <section className="rounded-2xl border border-border bg-card">
          <header className="border-b border-border px-4 py-3 sm:px-5">
            <h2 className="text-[0.95rem] font-semibold text-titulo">Certidões, certificado digital, licenças e alvarás</h2>
            <p className="text-xs text-muted-foreground">Fonte: vencimentos cadastrados pela empresa e pelo escritório</p>
          </header>
          {venc.length ? (
            <ul className="divide-y divide-border">
              {venc.slice(0, 8).map((v) => {
                const s = situacaoVencimento(v.validade, hoje);
                return (
                  <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{v.descricao}</span>
                      <span className="block text-xs text-muted-foreground">validade {formatarData(v.validade)}</span>
                    </span>
                    <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium", s.tom === "perigo" ? "bg-perigo-bg text-perigo-fg" : s.tom === "alerta" ? "bg-alerta-bg text-alerta-fg" : "bg-sucesso-bg text-sucesso-fg")}>{s.rotulo}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-5 py-4 text-sm text-muted-foreground">Sem dados suficientes: nenhum documento com validade cadastrado.</p>
          )}
          <div className="border-t border-border px-4 py-3 sm:px-5">
            <Link href={`${base}/vencimentos`} className="text-sm font-medium text-primary hover:underline">
              Ver e cadastrar vencimentos
            </Link>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card">
          <header className="border-b border-border px-4 py-3 sm:px-5">
            <h2 className="text-[0.95rem] font-semibold text-titulo">Limite do Simples Nacional</h2>
            <p className="text-xs text-muted-foreground">Estimativa pelo faturamento das notas (ou o informado ao escritório)</p>
          </header>
          {!simples ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">A empresa não está no Simples Nacional: o limite não se aplica.</p>
          ) : !limite || (limite.acumulado <= 0 && limite.rbt12 <= 0) ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">Sem dados suficientes: falta o faturamento do ano para acompanhar o limite.</p>
          ) : (
            <div className="space-y-4 px-4 py-4 sm:px-5">
              {(
                [
                  [`Faturamento de ${comp.slice(0, 4)} (até ${formatarCompetencia(comp)})`, limite.acumulado],
                  ["Últimos 12 meses (RBT12)", limite.rbt12],
                  [`Projeção para ${comp.slice(0, 4)} no ritmo atual`, limite.projecao],
                ] as const
              ).map(([rotulo, v]) => (
                <div key={rotulo} className="flex justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">{rotulo}</span>
                  <span className="font-semibold numero valor-sensivel">{formatarMoeda(v)}</span>
                </div>
              ))}
              {(
                [
                  ["Sublimite (ICMS e ISS saem do DAS)", sub],
                  ["Limite do Simples", teto],
                ] as const
              ).map(([rotulo, lim]) => {
                const pct = Math.min(100, (limite!.acumulado / lim) * 100);
                return (
                  <div key={rotulo}>
                    <div className="flex justify-between gap-3 text-sm">
                      <span>{rotulo}: {formatarMoeda(lim)}</span>
                      <span className="numero font-medium">{pct.toFixed(1).replace(".", ",")}% usado</span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                      <div className={cn("h-full rounded-full", pct >= 100 ? "bg-perigo" : pct >= 80 ? "bg-atencao" : "bg-primary")} style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">Margem disponível: <span className="numero valor-sensivel">{formatarMoeda(Math.max(0, lim - limite!.acumulado))}</span></p>
                  </div>
                );
              })}
              {limite.projecao > sub ? (
                <p className="rounded-lg bg-alerta-bg px-3 py-2 text-xs text-alerta-fg">No ritmo atual, a receita do ano passa de {formatarMoeda(limite.projecao > teto ? teto : sub)}. Converse com o escritório para planejar.</p>
              ) : null}
              <p className="text-xs text-muted-foreground">Estimativa do portal; a apuração oficial é a do escritório. Limites da Lei Complementar 123/2006.</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
