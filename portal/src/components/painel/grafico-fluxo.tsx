import { formatarMoeda } from "@/lib/dinheiro";
import { nomeMes } from "@/lib/formatos";
import { cn } from "@/lib/utils";

export interface FaixaFluxo {
  inicio: string;
  fim: string;
  entradas: number;
  saidas: number;
}

function rotulo(f: FaixaFluxo, passo: "dia" | "semana" | "mes") {
  if (passo === "mes") return nomeMes(Number(f.inicio.slice(5, 7)), true);
  return `${f.inicio.slice(8, 10)}/${f.inicio.slice(5, 7)}`;
}

/**
 * Gráfico central do painel: o que entrou e o que saiu em cada dia, semana ou
 * mês do período (pelo que foi de fato recebido e pago). Barras lado a lado,
 * com o valor de cada faixa ao passar o mouse e uma frase para leitores de tela.
 */
export function GraficoFluxo({ serie, passo }: { serie: FaixaFluxo[]; passo: "dia" | "semana" | "mes" }) {
  const maximo = Math.max(1, ...serie.flatMap((f) => [f.entradas, f.saidas]));
  const total = serie.reduce((s, f) => ({ e: s.e + f.entradas, s: s.s + f.saidas }), { e: 0, s: 0 });
  const vazio = total.e === 0 && total.s === 0;
  // Mostra no máximo ~10 rótulos embaixo, para não amontoar
  const cada = Math.max(1, Math.ceil(serie.length / 10));
  return (
    <div>
      <div
        role="img"
        aria-label={`Entradas de ${formatarMoeda(total.e)} e saídas de ${formatarMoeda(total.s)} no período, ${serie.length} ${passo === "mes" ? "meses" : passo === "semana" ? "semanas" : "dias"}.`}
        className="relative grid h-48 items-end gap-[3px] border-b border-border sm:gap-1.5"
        style={{ gridTemplateColumns: `repeat(${serie.length}, minmax(0, 1fr))` }}
      >
        {[0.25, 0.5, 0.75].map((y) => (
          <span key={y} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border/80" style={{ bottom: `${y * 100}%` }} />
        ))}
        {serie.map((f) => (
          <div
            key={f.inicio}
            className="group relative flex h-full items-end justify-center gap-[2px]"
            title={`${f.inicio === f.fim ? `${f.inicio.slice(8, 10)}/${f.inicio.slice(5, 7)}` : `${f.inicio.slice(8, 10)}/${f.inicio.slice(5, 7)} a ${f.fim.slice(8, 10)}/${f.fim.slice(5, 7)}`}: entradas ${formatarMoeda(f.entradas)}, saídas ${formatarMoeda(f.saidas)}`}
          >
            <span className="cresce-suave w-1/2 max-w-4 rounded-t-[3px] bg-[var(--grafico-3)] transition-opacity group-hover:opacity-80" style={{ height: `${(f.entradas / maximo) * 100}%`, minHeight: f.entradas ? 2 : 0 }} />
            <span className="cresce-suave w-1/2 max-w-4 rounded-t-[3px] bg-[var(--grafico-4)]/75 transition-opacity group-hover:opacity-80" style={{ height: `${(f.saidas / maximo) * 100}%`, minHeight: f.saidas ? 2 : 0 }} />
          </div>
        ))}
        {vazio ? <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Nenhum recebimento ou pagamento registrado no período.</p> : null}
      </div>
      <div className="mt-1.5 grid gap-[3px] text-[10.5px] text-muted-foreground sm:gap-1.5" style={{ gridTemplateColumns: `repeat(${serie.length}, minmax(0, 1fr))` }} aria-hidden>
        {serie.map((f, i) => (
          <span key={f.inicio} className={cn("whitespace-nowrap text-center numero", i % cada !== 0 && "invisible")}>
            {rotulo(f, passo)}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[var(--grafico-3)]" aria-hidden /> Entradas (recebido)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[var(--grafico-4)]/75" aria-hidden /> Saídas (pago)
        </span>
      </div>
    </div>
  );
}
