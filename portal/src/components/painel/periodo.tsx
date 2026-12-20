import Link from "next/link";
import { cn } from "@/lib/utils";
import { PERIODOS, type FaixaPeriodo } from "@/lib/painel/periodo";

/**
 * Seletor de período do painel: Hoje, 7, 30 e 90 dias, o ano e um período
 * escolhido. Funciona por endereço (sem depender de JavaScript): a página
 * volta do servidor já com os números do período.
 */
export function SeletorPeriodo({ base, faixa }: { base: string; faixa: FaixaPeriodo }) {
  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
      <nav aria-label="Período" className="-mx-3 w-[calc(100%+1.5rem)] overflow-x-auto px-3 sm:mx-0 sm:w-auto sm:px-0">
        <ul className="flex min-w-max rounded-[10px] border border-border bg-card p-0.5">
          {PERIODOS.map(([valor, rotulo]) => {
            const ativo = faixa.periodo === valor;
            const href = valor === "30" ? base : valor === "pers" ? `${base}?periodo=pers&de=${faixa.inicio}&ate=${faixa.fim}` : `${base}?periodo=${valor}`;
            return (
              <li key={valor}>
                <Link
                  href={href}
                  scroll={false}
                  aria-current={ativo ? "true" : undefined}
                  className={cn(
                    "inline-flex h-8 items-center rounded-lg px-3 text-[13px] transition-colors",
                    ativo ? "bg-primary font-medium text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {rotulo}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {faixa.periodo === "pers" ? (
        <form method="get" action={base} className="flex flex-wrap items-center gap-1.5 text-[13px]">
          <input type="hidden" name="periodo" value="pers" />
          <label className="sr-only" htmlFor="periodo-de">
            De
          </label>
          <input id="periodo-de" name="de" type="date" defaultValue={faixa.inicio} className="h-8 rounded-lg border border-input bg-card px-2" />
          <span className="text-muted-foreground">até</span>
          <label className="sr-only" htmlFor="periodo-ate">
            Até
          </label>
          <input id="periodo-ate" name="ate" type="date" defaultValue={faixa.fim} className="h-8 rounded-lg border border-input bg-card px-2" />
          <button type="submit" className="h-8 rounded-lg border border-input px-3 font-medium hover:bg-muted">
            Aplicar
          </button>
        </form>
      ) : null}
    </div>
  );
}
