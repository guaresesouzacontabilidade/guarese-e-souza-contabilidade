import type { Metadata } from "next";
import Link from "next/link";
import { exigirEquipe } from "@/lib/auth/sessao";
import { CabecalhoPagina, Indicador } from "@/components/ui/pagina";
import { Alerta, EstadoVazio } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { GraficoBarras } from "@/components/calculos/grafico-regimes";
import { buscarTudo } from "@/lib/supabase/paginar";
import { formatarMoeda } from "@/lib/dinheiro";
import { mensagemErro } from "@/lib/acoes";
import { hojeISO, somarDias } from "@/lib/competencia";
import { STATUS_ABERTOS } from "@/lib/obrigacoes/rotulos";
import { CONFIANCA } from "@/lib/auditor-fiscal/rotulos";
import { NOME_TIPO } from "@/lib/estudos/rotulos";
import { REGIMES } from "@/lib/rotulos";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Central de inteligência fiscal" };

type Etapa = "potencial" | "analise" | "confirmada";

/** Um achado da carteira, venha do auditor fiscal ou do planejamento tributário. */
interface Achado {
  chave: string;
  empresaId: string;
  origem: "auditor" | "planejamento";
  titulo: string;
  valor: number;
  risco: boolean;
  etapa: Etapa;
  detalhe: string;
  href: string;
}

const ETAPA: Record<Etapa, { rotulo: string; tom: "alerta" | "info" | "sucesso" }> = {
  potencial: { rotulo: "Para revisar", tom: "alerta" },
  analise: { rotulo: "Em análise", tom: "info" },
  confirmada: { rotulo: "Apresentada ao cliente", tom: "sucesso" },
};

export default async function CentralInteligenciaFiscal() {
  const s = await exigirEquipe();
  const hoje = hojeISO();
  const dados = await Promise.all([
    buscarTudo((de, ate) => s.supabase.from("empresas").select("id, razao_social, nome_fantasia, regime_tributario").eq("ativa", true).range(de, ate)),
    buscarTudo((de, ate) =>
      s.supabase
        .from("auditor_achados")
        .select("id, empresa_id, tipo, situacao, valor_estimado, titulo, confianca")
        .in("tipo", ["oportunidade", "risco"])
        .in("situacao", ["novo", "confirmado", "publicado", "resolvido"])
        .range(de, ate),
    ),
    buscarTudo((de, ate) =>
      s.supabase
        .from("estudo_oportunidades")
        .select("id, empresa_id, tipo, estado, titulo, economia_anual, valor_unico, situacao")
        .in("estado", ["oportunidade", "alerta"])
        .neq("situacao", "descartada")
        .range(de, ate),
    ),
    buscarTudo((de, ate) => s.supabase.from("notas_automaticas").select("empresa_id, pausada, erros_seguidos").range(de, ate)),
    s.supabase.from("tarefas").select("id", { count: "exact", head: true }).in("status", [...STATUS_ABERTOS]).lte("prazo_interno", somarDias(hoje, 7)),
  ])
    .then(([empresas, auditor, estudos, notas, obrigacoes]) => ({ empresas, auditor, estudos, notas, obrigacoes7: obrigacoes.count ?? 0, erro: null as string | null }))
    .catch((e: unknown) => ({ empresas: [], auditor: [], estudos: [], notas: [], obrigacoes7: 0, erro: mensagemErro(e) }));

  const empresas = new Map(dados.empresas.map((e) => [e.id, e]));
  const nome = (id: string) => {
    const e = empresas.get(id);
    return e ? (e.nome_fantasia || e.razao_social) : "Empresa";
  };

  // Do achado à economia confirmada: novo → para revisar; revisado pela equipe → em análise; publicado/apresentado → confirmado
  const achados: Achado[] = [
    ...dados.auditor
      .filter((a) => empresas.has(a.empresa_id))
      .map((a) => ({
        chave: `a-${a.id}`,
        empresaId: a.empresa_id,
        origem: "auditor" as const,
        titulo: a.titulo,
        valor: Number(a.valor_estimado ?? 0),
        risco: a.tipo === "risco",
        etapa: (a.situacao === "novo" ? "potencial" : a.situacao === "confirmado" ? "analise" : "confirmada") as Etapa,
        detalhe: `Auditor fiscal · ${(CONFIANCA[a.confianca]?.rotulo ?? a.confianca).toLowerCase()}`,
        href: `/e/${a.empresa_id}/auditor-fiscal`,
      })),
    ...dados.estudos
      .filter((e) => empresas.has(e.empresa_id))
      .map((e) => ({
        chave: `p-${e.id}`,
        empresaId: e.empresa_id,
        origem: "planejamento" as const,
        titulo: e.titulo,
        valor: Number(e.economia_anual ?? 0) + Number(e.valor_unico ?? 0),
        risco: e.estado === "alerta",
        etapa: (e.situacao === "nova" ? "potencial" : e.situacao === "aprovada" ? "analise" : "confirmada") as Etapa,
        detalhe: `Planejamento tributário · ${NOME_TIPO[e.tipo] ?? e.tipo}`,
        href: `/escritorio/oportunidades/${e.empresa_id}`,
      })),
  ];

  const economias = achados.filter((a) => !a.risco);
  const somar = (lista: Achado[]) => lista.reduce((t, a) => t + a.valor, 0);
  const porEtapa = (etapa: Etapa) => economias.filter((a) => a.etapa === etapa);
  const potencial = somar(porEtapa("potencial"));
  const analise = somar(porEtapa("analise"));
  const confirmada = somar(porEtapa("confirmada"));
  const riscos = achados.filter((a) => a.risco && a.etapa !== "confirmada");
  const valorRisco = somar(riscos);
  const total = potencial + analise + confirmada;

  // Recomendações: o que ainda pede ação da equipe, do maior valor para o menor
  const recomendacoes = achados
    .filter((a) => a.etapa !== "confirmada")
    .sort((a, b) => Number(b.risco) - Number(a.risco) || b.valor - a.valor)
    .slice(0, 12);

  // Onde trocar de regime compensa (estudo do regime com economia)
  const trocas = dados.estudos
    .filter((e) => e.tipo === "regime" && e.estado === "oportunidade" && empresas.has(e.empresa_id) && Number(e.economia_anual ?? 0) > 0)
    .sort((a, b) => Number(b.economia_anual) - Number(a.economia_anual))
    .slice(0, 8);

  const notasLigadas = dados.notas.filter((n) => !n.pausada).length;
  const notasComErro = dados.notas.filter((n) => !n.pausada && Number(n.erros_seguidos ?? 0) > 0).length;
  const novosAuditor = dados.auditor.filter((a) => a.situacao === "novo").length;
  const novosEstudos = dados.estudos.filter((e) => e.situacao === "nova").length;

  const ferramentas = [
    { rotulo: "Auditor fiscal", href: "/escritorio/auditor-fiscal", status: novosAuditor ? `${novosAuditor} achado(s) para revisar` : "Nada novo para revisar" },
    { rotulo: "Planejamento tributário", href: "/escritorio/oportunidades", status: novosEstudos ? `${novosEstudos} estudo(s) para revisar` : "Estudos revisados" },
    { rotulo: "Apuração do ICMS", href: "/escritorio/icms", status: "Carteira por competência, com DARE em lote" },
    { rotulo: "Previsão de impostos", href: "/escritorio/empresas", status: "Na ficha de cada empresa, em Cálculos" },
    {
      rotulo: "Notas automáticas",
      href: "/escritorio/notas-automaticas",
      status: notasLigadas ? `${notasLigadas} empresa(s) ligada(s)${notasComErro ? ` · ${notasComErro} com erro` : ""}` : "Nenhuma empresa ligada",
    },
    { rotulo: "Obrigações fiscais", href: "/escritorio/obrigacoes", status: dados.obrigacoes7 ? `${dados.obrigacoes7} em aberto com prazo em até 7 dias` : "Nada vencendo nos próximos 7 dias" },
  ];

  return (
    <>
      <CabecalhoPagina
        titulo="Central de inteligência fiscal"
        descricao="O que o auditor fiscal e o planejamento tributário encontraram na carteira, do achado à economia apresentada. Nada chega ao cliente sem a revisão da equipe."
      />
      {dados.erro ? <Alerta tom="perigo" className="mb-4">{dados.erro}</Alerta> : null}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
        <Indicador rotulo="Economia potencial" valor={formatarMoeda(potencial)} detalhe={`${porEtapa("potencial").length} achado(s) para revisar`} tom={potencial ? "alerta" : "neutro"} />
        <Indicador rotulo="Economia em análise" valor={formatarMoeda(analise)} detalhe="revisada, ainda não apresentada" tom={analise ? "info" : "neutro"} />
        <Indicador rotulo="Economia confirmada" valor={formatarMoeda(confirmada)} detalhe="apresentada ao cliente" tom={confirmada ? "sucesso" : "neutro"} />
        <Indicador
          rotulo="Riscos identificados"
          valor={riscos.length}
          detalhe={valorRisco ? `${formatarMoeda(valorRisco)} em risco` : riscos.length ? "sem valor estimado" : "nenhum em aberto"}
          tom={riscos.length ? "perigo" : "neutro"}
        />
      </div>

      {total > 0 ? (
        <section className="mb-4 rounded-2xl border border-border bg-card p-4 sm:p-5" aria-labelledby="funil-titulo">
          <h2 id="funil-titulo" className="text-[0.95rem] font-semibold text-titulo">
            Do achado à economia confirmada
          </h2>
          <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span className="bg-alerta" style={{ width: `${(potencial / total) * 100}%` }} />
            <span className="bg-info" style={{ width: `${(analise / total) * 100}%` }} />
            <span className="bg-sucesso" style={{ width: `${(confirmada / total) * 100}%` }} />
          </div>
          <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-3">
            {[
              ["bg-alerta", "Para revisar", potencial],
              ["bg-info", "Em análise", analise],
              ["bg-sucesso", "Apresentada", confirmada],
            ].map(([cor, rotulo, v]) => (
              <div key={rotulo as string} className="flex items-center gap-2">
                <span className={cn("size-2.5 rounded-full", cor as string)} aria-hidden />
                <dt className="text-muted-foreground">{rotulo as string}</dt>
                <dd className="ml-auto font-medium numero sm:ml-0">
                  {formatarMoeda(v as number)} <span className="text-xs text-muted-foreground">({Math.round(((v as number) / total) * 100)}%)</span>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] [&>*]:min-w-0">
        <section className="rounded-2xl border border-border bg-card" aria-labelledby="rec-titulo">
          <header className="border-b border-border px-4 py-3 sm:px-5">
            <h2 id="rec-titulo" className="text-[0.95rem] font-semibold text-titulo">
              Recomendações
            </h2>
            <p className="text-xs text-muted-foreground">Riscos primeiro, depois as maiores economias. Cada item abre a memória de cálculo e a fundamentação para a revisão.</p>
          </header>
          {recomendacoes.length ? (
            <ul className="divide-y divide-border" aria-label="Recomendações">
              {recomendacoes.map((a) => (
                <li key={a.chave} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">{nome(a.empresaId)}</p>
                    <p className="text-sm font-medium">
                      {a.risco ? <Badge variante="perigo" className="mr-1.5 align-middle">Risco</Badge> : null}
                      {a.titulo}
                    </p>
                    <p className="text-xs text-muted-foreground">{a.detalhe}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 sm:gap-4">
                  <div className="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-1">
                    {a.valor ? (
                      <span className={cn("text-sm font-semibold numero", a.risco ? "text-perigo" : "text-sucesso")}>{formatarMoeda(a.valor)}</span>
                    ) : (
                      <span className="text-xs text-muted-foreground">sem valor estimado</span>
                    )}
                    <Badge variante={ETAPA[a.etapa].tom}>{ETAPA[a.etapa].rotulo}</Badge>
                  </div>
                  <Link href={a.href as never} className="ml-auto inline-flex min-h-9 shrink-0 items-center text-sm font-medium text-primary underline-offset-2 hover:underline sm:ml-0">
                    Revisar
                  </Link>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EstadoVazio className="rounded-none border-0 sig:border-0" titulo="Nada para revisar agora" descricao="Os robôs estudam a carteira toda noite. Quando acharem algo, aparece aqui para a equipe revisar antes de apresentar ao cliente." />
          )}
        </section>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-border bg-card" aria-labelledby="ferr-titulo">
            <h2 id="ferr-titulo" className="border-b border-border px-4 py-3 text-[0.95rem] font-semibold text-titulo">
              Ferramentas
            </h2>
            <ul className="divide-y divide-border">
              {ferramentas.map((f) => (
                <li key={f.rotulo}>
                  <Link href={f.href as never} className="block px-4 py-2.5 hover:bg-muted/50">
                    <span className="block text-sm font-medium">{f.rotulo}</span>
                    <span className="block text-xs text-muted-foreground">{f.status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      {trocas.length ? (
        <section className="mt-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <GraficoBarras
            titulo="Onde trocar de regime compensa (economia estimada por ano)"
            legenda="Estudo do regime com os dados do portal nos últimos 12 meses. Clique na empresa para ver o comparativo completo, com o custo de cada regime."
            barras={trocas.map((t) => {
              const e = empresas.get(t.empresa_id);
              return {
                chave: t.id,
                rotulo: nome(t.empresa_id),
                marca: e?.regime_tributario ? `hoje: ${REGIMES[e.regime_tributario] ?? e.regime_tributario}` : undefined,
                valor: Number(t.economia_anual),
                tom: "melhor" as const,
                href: `/e/${t.empresa_id}/calculos/comparativo`,
              };
            })}
          />
        </section>
      ) : null}
    </>
  );
}
