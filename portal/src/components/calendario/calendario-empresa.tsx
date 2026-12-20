"use client";

import { ApagarCompromisso } from "./novo-compromisso";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Folha } from "@/components/ui/dialog";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";

export type TipoEvento = "imposto" | "pagar" | "receber" | "certificado" | "documento" | "solicitacao" | "compromisso";

export interface EventoCalendario {
  id: string;
  data: string;
  tipo: TipoEvento;
  titulo: string;
  /** Competência, quando o compromisso é de um mês (mostrada à parte do vencimento). */
  competencia?: string | null;
  valor?: number | null;
  situacao: string;
  tom: "perigo" | "alerta" | "info" | "sucesso";
  href: string;
  acao: string;
  /** Compromisso próprio: dá para apagar */
  apagar?: { empresaId: string; id: string };
}

export const TIPOS_EVENTO: [TipoEvento, string][] = [
  ["imposto", "Impostos"],
  ["pagar", "A pagar"],
  ["receber", "A receber"],
  ["certificado", "Certificados e licenças"],
  ["documento", "Documentos"],
  ["solicitacao", "Solicitações"],
  ["compromisso", "Meus compromissos"],
];

const COR: Record<TipoEvento, string> = {
  imposto: "bg-primary",
  pagar: "bg-perigo",
  receber: "bg-sucesso",
  certificado: "bg-atencao",
  documento: "bg-info",
  solicitacao: "bg-muted-foreground",
  compromisso: "bg-institucional",
};
const TOM: Record<EventoCalendario["tom"], string> = {
  perigo: "bg-perigo-bg text-perigo-fg",
  alerta: "bg-alerta-bg text-alerta-fg",
  info: "bg-info-bg text-info-fg",
  sucesso: "bg-sucesso-bg text-sucesso-fg",
};
const SEMANA = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

const somar = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const diaDaSemana = (d: string) => (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7;

/**
 * Calendário da empresa: impostos, contas a pagar e a receber, certificados e
 * licenças, documentos a enviar e solicitações. Mês, semana ou lista; tocar
 * num dia abre os compromissos daquele dia com as ações. A data, a vista e
 * os filtros ficam no endereço (voltar mantém tudo).
 */
export function CalendarioEmpresa({ eventos, mes, hoje }: { eventos: EventoCalendario[]; mes: string; hoje: string }) {
  const router = useRouter();
  const caminho = usePathname();
  const sp = useSearchParams();
  const vista = sp.get("vista") === "semana" ? "semana" : sp.get("vista") === "lista" ? "lista" : "mes";
  const selecionada = sp.get("dia");
  const ocultos = new Set((sp.get("ocultar") ?? "").split(",").filter(Boolean));
  const [aberto, setAberto] = React.useState<string | null>(null);

  const mudar = (mudancas: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(mudancas)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    router.replace(`${caminho}?${q.toString()}`, { scroll: false });
  };
  const visiveis = eventos.filter((e) => !ocultos.has(e.tipo));
  const porDia = new Map<string, EventoCalendario[]>();
  for (const e of visiveis) porDia.set(e.data, [...(porDia.get(e.data) ?? []), e]);

  // Semana: a da data escolhida (ou de hoje, se for deste mês)
  const ancora = selecionada ?? (hoje.slice(0, 7) === mes.slice(0, 7) ? hoje : mes);
  const inicioSemana = somar(ancora, -diaDaSemana(ancora));
  const diasSemana = Array.from({ length: 7 }, (_, i) => somar(inicioSemana, i));
  // Mês: grade de segunda a domingo
  const primeiro = `${mes.slice(0, 7)}-01`;
  const inicioGrade = somar(primeiro, -diaDaSemana(primeiro));
  const dias = Array.from({ length: 42 }, (_, i) => somar(inicioGrade, i));
  const linhas = dias.slice(35).some((d) => d.slice(0, 7) === mes.slice(0, 7)) ? 6 : 5;

  const abrirDia = (d: string) => {
    setAberto(d);
    mudar({ dia: d });
  };
  const mesSeguinte = (n: number) => {
    const x = new Date(`${primeiro}T12:00:00Z`);
    x.setUTCMonth(x.getUTCMonth() + n);
    mudar({ mes: x.toISOString().slice(0, 7), dia: null });
  };
  const nomeMes = new Date(`${primeiro}T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  const eventosDoDia = aberto ? (porDia.get(aberto) ?? []) : [];

  const pontos = (d: string) => {
    const l = porDia.get(d) ?? [];
    return (
      <span className="mt-1 flex flex-wrap justify-center gap-0.5" aria-hidden>
        {l.slice(0, 4).map((e) => (
          <span key={e.id} className={cn("size-1.5 rounded-full", COR[e.tipo])} />
        ))}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => mesSeguinte(-1)} className="grid size-9 place-items-center rounded-lg border border-border hover:bg-muted" aria-label="Mês anterior">
            <ChevronLeft className="size-4" />
          </button>
          <span className="min-w-40 text-center text-sm font-semibold first-letter:uppercase">{nomeMes}</span>
          <button type="button" onClick={() => mesSeguinte(1)} className="grid size-9 place-items-center rounded-lg border border-border hover:bg-muted" aria-label="Próximo mês">
            <ChevronRight className="size-4" />
          </button>
        </div>
        <div className="inline-flex rounded-[10px] border border-border bg-card p-0.5" role="group" aria-label="Vista do calendário">
          {(
            [
              ["mes", "Mês"],
              ["semana", "Semana"],
              ["lista", "Lista"],
            ] as const
          ).map(([v, r]) => (
            <button
              key={v}
              type="button"
              aria-pressed={vista === v}
              onClick={() => mudar({ vista: v === "mes" ? null : v })}
              className={cn("h-8 rounded-lg px-3 text-[13px]", vista === v ? "bg-primary font-medium text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-1.5" aria-label="Mostrar no calendário">
          {TIPOS_EVENTO.map(([t, r]) => {
            const ligado = !ocultos.has(t);
            return (
              <li key={t}>
                <button
                  type="button"
                  aria-pressed={ligado}
                  onClick={() => {
                    const n = new Set(ocultos);
                    if (ligado) n.add(t);
                    else n.delete(t);
                    mudar({ ocultar: n.size ? [...n].join(",") : null });
                  }}
                  className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px]", ligado ? "border-border text-foreground" : "border-dashed border-border text-muted-foreground line-through")}
                >
                  <span className={cn("size-2 rounded-full", COR[t])} aria-hidden /> {r}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {vista === "lista" ? (
        <ol className="divide-y divide-border rounded-2xl border border-border bg-card">
          {[...porDia.keys()].sort().map((d) => (
            <li key={d} className="px-4 py-3 sm:px-5">
              <p className={cn("mb-1.5 text-xs font-semibold uppercase tracking-[0.06em]", d === hoje ? "text-primary" : "text-muted-foreground")}>
                {formatarData(d)} · {SEMANA[diaDaSemana(d)]}
                {d === hoje ? " · hoje" : ""}
              </p>
              <ul className="space-y-1.5">{(porDia.get(d) ?? []).map((e) => <LinhaEvento key={e.id} e={e} />)}</ul>
            </li>
          ))}
          {porDia.size === 0 ? <li className="px-5 py-6 text-sm text-muted-foreground">Nenhum compromisso neste mês.</li> : null}
        </ol>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="grid grid-cols-7 border-b border-border text-center text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            {SEMANA.map((s) => (
              <span key={s} className="py-2">
                {s}
              </span>
            ))}
          </div>
          <div className={cn("grid grid-cols-7", vista === "semana" ? "" : linhas === 6 ? "grid-rows-6" : "grid-rows-5")}>
            {(vista === "semana" ? diasSemana : dias.slice(0, linhas * 7)).map((d) => {
              const doMes = d.slice(0, 7) === mes.slice(0, 7) || vista === "semana";
              const lista = porDia.get(d) ?? [];
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => abrirDia(d)}
                  aria-label={`${formatarData(d)}: ${lista.length ? `${lista.length} compromisso(s)` : "sem compromissos"}`}
                  className={cn(
                    "flex flex-col items-center border-b border-r border-border px-0.5 py-2 text-sm transition-colors hover:bg-muted/60 [&:nth-child(7n)]:border-r-0",
                    vista === "semana" ? "min-h-40 items-stretch px-1.5 text-left" : "min-h-14 sm:min-h-20",
                    !doMes && "bg-muted/30 text-muted-foreground",
                    selecionada === d && "bg-secondary",
                  )}
                >
                  <span className={cn("grid size-7 place-items-center rounded-full numero", d === hoje && "bg-primary font-semibold text-primary-foreground", vista === "semana" && "self-center")}>{Number(d.slice(8, 10))}</span>
                  {vista === "semana" ? (
                    <span className="mt-1 space-y-1">
                      {lista.slice(0, 4).map((e) => (
                        <span key={e.id} className={cn("block truncate rounded px-1 py-0.5 text-[11px]", TOM[e.tom])}>
                          {e.titulo}
                        </span>
                      ))}
                      {lista.length > 4 ? <span className="block text-[11px] text-muted-foreground">+{lista.length - 4}</span> : null}
                    </span>
                  ) : (
                    pontos(d)
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <Folha aberto={Boolean(aberto)} aoMudar={(v) => !v && setAberto(null)} titulo={aberto ? `Compromissos de ${formatarData(aberto)}` : "Compromissos"}>
        <div className="px-4 pb-3">
          {eventosDoDia.length ? <ul className="space-y-2">{eventosDoDia.map((e) => <LinhaEvento key={e.id} e={e} />)}</ul> : <p className="px-1 py-4 text-sm text-muted-foreground">Nenhum compromisso neste dia.</p>}
          <button type="button" onClick={() => setAberto(null)} className="mt-3 h-11 w-full rounded-[10px] border border-border text-sm font-medium">
            Fechar
          </button>
        </div>
      </Folha>
    </div>
  );
}

function LinhaEvento({ e }: { e: EventoCalendario }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5">
      <span className={cn("size-2.5 shrink-0 rounded-full", COR[e.tipo])} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-titulo">{e.titulo}</span>
        <span className="block text-xs text-muted-foreground">
          {TIPOS_EVENTO.find(([t]) => t === e.tipo)?.[1]}
          {e.competencia ? ` · competência ${e.competencia.slice(5, 7)}/${e.competencia.slice(0, 4)}` : ""}
          {e.valor != null ? ` · ` : ""}
          {e.valor != null ? <span className="numero valor-sensivel">{formatarMoeda(e.valor)}</span> : null}
        </span>
        <span className={cn("mt-1 inline-flex h-5 items-center rounded px-1.5 text-[11px] font-medium", TOM[e.tom])}>{e.situacao}</span>
      </span>
      {e.apagar ? (
        <ApagarCompromisso empresaId={e.apagar.empresaId} id={e.apagar.id} />
      ) : (
        <Link href={e.href} className="inline-flex h-8 shrink-0 items-center rounded-lg border border-input px-3 text-xs font-medium hover:border-primary hover:text-primary">
          {e.acao}
        </Link>
      )}
    </li>
  );
}
