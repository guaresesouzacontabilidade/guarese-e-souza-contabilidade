import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { textoHora, trabalhandoAgora, type EquipeDoDia } from "@/lib/escalas/equipe-do-dia";

const diaLongo = (dia: string) =>
  new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" });

/**
 * Equipe por horário: uma linha por pessoa com o turno do dia, a contagem de
 * pessoas em cada hora e, no dia de hoje, quem está trabalhando agora.
 */
export function EquipePorHorario({
  equipe,
  dia,
  hoje,
  agoraMin,
  base,
  anterior,
  seguinte,
  semEscala,
}: {
  equipe: EquipeDoDia;
  dia: string;
  hoje: string;
  agoraMin: number;
  base: string;
  anterior: string;
  seguinte: string;
  semEscala: boolean;
}) {
  const ehHoje = dia === hoje;
  const pessoas = equipe.trabalham;
  const ini = pessoas.length ? Math.max(0, Math.floor(Math.min(...pessoas.map((p) => p.inicio)) / 60)) : 6;
  const fim = pessoas.length ? Math.min(24, Math.ceil(Math.max(...pessoas.map((p) => Math.min(p.fim, 1440))) / 60)) : 22;
  const horas = Array.from({ length: Math.max(1, fim - ini) }, (_, i) => ini + i);
  const largura = (fim - ini) * 60;
  const pos = (min: number) => `${((Math.min(Math.max(min, ini * 60), fim * 60) - ini * 60) / largura) * 100}%`;
  const agora = ehHoje ? trabalhandoAgora(equipe, agoraMin) : [];
  const rascunho = pessoas.some((p) => p.rascunho);
  const passo = horas.length > 12 ? 3 : 2;

  return (
    <section className="mb-4 rounded-2xl border border-border bg-card" aria-labelledby="equipe-horario-titulo" data-testid="equipe-por-horario">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <h2 id="equipe-horario-titulo" className="text-[0.95rem] font-semibold text-titulo">
            Equipe por horário
          </h2>
          <p className="text-xs capitalize text-muted-foreground">
            {diaLongo(dia)}
            {ehHoje ? " · hoje" : ""}
          </p>
        </div>
        {rascunho ? <Badge variante="alerta">escala em rascunho</Badge> : null}
        <nav aria-label="Escolher o dia" className="flex items-center gap-1">
          <Link href={`${base}?dia=${anterior}`} aria-label="Dia anterior" className="inline-flex size-9 items-center justify-center rounded-lg border border-border hover:bg-muted">
            <ChevronLeft className="size-4" />
          </Link>
          {!ehHoje ? (
            <Link href={base} className="inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm hover:bg-muted">
              Hoje
            </Link>
          ) : null}
          <Link href={`${base}?dia=${seguinte}`} aria-label="Dia seguinte" className="inline-flex size-9 items-center justify-center rounded-lg border border-border hover:bg-muted">
            <ChevronRight className="size-4" />
          </Link>
        </nav>
      </header>

      {semEscala ? (
        <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">Sem escala para este mês. Monte e publique a escala para ver aqui quem trabalha em cada horário.</p>
      ) : (
        <div className="space-y-3 px-4 py-3 sm:px-5">
          {ehHoje ? (
            <p className="text-sm" data-testid="trabalhando-agora">
              <span className="font-semibold">Agora ({textoHora(agoraMin)}):</span>{" "}
              {agora.length ? `${agora.length} trabalhando — ${agora.map((p) => p.nome.split(" ")[0]).join(", ")}` : "ninguém na escala neste horário"}
            </p>
          ) : null}

          {pessoas.length ? (
            <div>
              {/* Eixo das horas */}
              <div className="relative ml-0 h-5 text-[11px] text-muted-foreground sm:ml-[11.75rem]" aria-hidden>
                {horas
                  .filter((h) => (h - ini) % passo === 0)
                  .map((h) => (
                    <span key={h} className="absolute -translate-x-1/2 numero first:translate-x-0" style={{ left: pos(h * 60) }}>
                      {String(h).padStart(2, "0")}h
                    </span>
                  ))}
              </div>
              <ul className="space-y-2" aria-label="Turnos do dia">
                {pessoas.map((p) => (
                  <li key={p.id} className="grid gap-1 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-center sm:gap-3">
                    <p className="min-w-0 text-sm leading-tight">
                      <span className="block truncate font-medium">{p.nome}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {p.turno} · {textoHora(p.inicio)}–{textoHora(p.fim)}
                        {p.desdeOntem ? " (desde ontem)" : p.fim > 1440 ? " (até amanhã)" : ""}
                      </span>
                    </p>
                    <div className="relative h-3 rounded-full bg-muted" aria-hidden>
                      <span
                        className={cn("absolute inset-y-0 rounded-full", p.rascunho ? "bg-primary/45" : "bg-primary")}
                        style={{ left: pos(p.inicio), width: `calc(${pos(Math.min(p.fim, 1440))} - ${pos(p.inicio)})` }}
                      />
                      {ehHoje && agoraMin >= ini * 60 && agoraMin <= fim * 60 ? <span className="absolute -inset-y-1 w-0.5 bg-perigo" style={{ left: pos(agoraMin) }} /> : null}
                    </div>
                  </li>
                ))}
              </ul>
              {/* Pessoas em cada hora */}
              <div className="mt-3 sm:ml-[11.75rem]">
                <p className="mb-1 text-xs text-muted-foreground">Pessoas em cada hora</p>
                <ol className="grid gap-px overflow-hidden rounded-md" style={{ gridTemplateColumns: `repeat(${horas.length}, minmax(0, 1fr))` }} aria-label="Pessoas em cada hora">
                  {horas.map((h) => (
                    <li
                      key={h}
                      title={`${String(h).padStart(2, "0")}h: ${equipe.porHora[h]} pessoa(s)`}
                      aria-label={`${String(h).padStart(2, "0")}h: ${equipe.porHora[h]} pessoa(s)`}
                      className={cn("py-1 text-center text-[11px] numero", equipe.porHora[h] ? "bg-secondary text-foreground" : "bg-perigo-bg text-perigo")}
                    >
                      {equipe.porHora[h]}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Ninguém escalado neste dia.</p>
          )}

          {equipe.folga.length || equipe.ferias.length || equipe.afastados.length ? (
            <dl className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-2 text-xs">
              {[
                ["De folga", equipe.folga],
                ["Férias", equipe.ferias],
                ["Afastados", equipe.afastados],
              ]
                .filter(([, l]) => (l as string[]).length)
                .map(([r, l]) => (
                  <div key={r as string} className="flex gap-1.5">
                    <dt className="text-muted-foreground">{r as string}:</dt>
                    <dd>{(l as string[]).join(", ")}</dd>
                  </div>
                ))}
            </dl>
          ) : null}
        </div>
      )}
    </section>
  );
}
