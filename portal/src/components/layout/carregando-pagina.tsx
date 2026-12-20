import { Esqueleto } from "@/components/ui/feedback";
import { SimboloTracado } from "@/components/marca/simbolo-tracado";

const CAIXA = "rounded-2xl border border-border bg-card shadow-[var(--sombra-card)]";

/**
 * Tela de carregamento (mostrada por ConteudoNavegacao): aparece na hora ao
 * clicar no menu, com o desenho da página — título, indicadores e lista —
 * enquanto os dados chegam do servidor. Sem ela, a tela ficava parada até
 * a página inteira ficar pronta.
 */
export function CarregandoPagina() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" data-testid="carregando-pagina" className="space-y-5">
      <span className="sr-only">Carregando a página…</span>
      <div className="flex items-center gap-3">
        {/* A linha da marca correndo pelo contorno do símbolo enquanto a página chega */}
        <SimboloTracado modo="carregando" className="size-7 shrink-0 text-primary" />
        <div className="min-w-0 flex-1 space-y-2">
          <Esqueleto className="h-7 w-56 max-w-full" />
          <Esqueleto className="h-4 w-80 max-w-full" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${CAIXA} p-4`}>
            <Esqueleto className="h-3 w-20" />
            <Esqueleto className="mt-3 h-7 w-16" />
          </div>
        ))}
      </div>
      <div className={`${CAIXA} space-y-3 p-4`}>
        <Esqueleto className="h-5 w-40" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Esqueleto key={i} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}
