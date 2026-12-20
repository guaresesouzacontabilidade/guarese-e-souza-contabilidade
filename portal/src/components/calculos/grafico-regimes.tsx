import Link from "next/link";
import { formatarMoeda } from "@/lib/dinheiro";
import { cn } from "@/lib/utils";

export interface BarraRegime {
  chave: string;
  rotulo: string;
  /** Valor da barra (custo em 12 meses ou economia por ano), em reais */
  valor: number;
  /** Texto curto ao lado do nome (ex.: "atual", "menor custo") */
  marca?: string;
  tom?: "atual" | "melhor" | "neutro" | "bloqueado";
  /** Valor parcial: só "pelo menos" */
  parcial?: boolean;
  /** Texto no lugar do valor (ex.: "não pode optar") */
  nota?: string;
  href?: string;
}

const COR: Record<NonNullable<BarraRegime["tom"]>, string> = {
  atual: "bg-foreground/75",
  melhor: "bg-sucesso",
  neutro: "bg-muted-foreground/45",
  bloqueado: "bg-muted-foreground/20",
};

/**
 * Barras horizontais para comparar regimes (ou a economia por empresa). Cada
 * linha tem o nome e o valor escritos; a barra só reforça a proporção.
 */
export function GraficoBarras({ titulo, legenda, barras, className }: { titulo: string; legenda?: string; barras: BarraRegime[]; className?: string }) {
  const maximo = Math.max(...barras.map((b) => b.valor), 0);
  return (
    <figure className={cn("space-y-2", className)} aria-label={titulo}>
      <figcaption className="text-sm font-semibold text-titulo">{titulo}</figcaption>
      <ul className="space-y-2.5">
        {barras.map((b) => {
          const largura = maximo > 0 ? Math.max(2, Math.round((b.valor / maximo) * 100)) : 0;
          const nome = (
            <>
              {b.rotulo}
              {b.marca ? <span className="block truncate text-xs font-normal text-muted-foreground">{b.marca}</span> : null}
            </>
          );
          return (
            <li key={b.chave} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[13rem_minmax(0,1fr)_8.5rem]">
              <span className="min-w-0 text-sm font-medium sm:col-start-1">
                {b.href ? (
                  <Link href={b.href as never} className="block truncate hover:underline">
                    {nome}
                  </Link>
                ) : (
                  nome
                )}
              </span>
              <span className="text-right text-sm numero sm:col-start-3 sm:row-start-1">
                {b.nota ? <span className="text-xs text-muted-foreground">{b.nota}</span> : `${b.parcial ? "≥ " : ""}${formatarMoeda(b.valor)}`}
              </span>
              <span className="col-span-2 h-2.5 overflow-hidden rounded-full bg-muted sm:col-span-1 sm:col-start-2 sm:row-start-1" aria-hidden>
                <span className={cn("block h-full rounded-full", COR[b.tom ?? "neutro"], b.parcial && "opacity-70")} style={{ width: `${b.nota ? 0 : largura}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
      {legenda ? <p className="text-xs text-muted-foreground">{legenda}</p> : null}
    </figure>
  );
}
