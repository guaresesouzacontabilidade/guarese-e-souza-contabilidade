import { formatarData } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";
import type { Estimativa } from "@/lib/guias/atualizacao";

const pct = (v: { toString(): string }) => `${v.toString().replace(".", ",")}%`;
const mes = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

/**
 * Valor atualizado de uma guia vencida (estimativa), com a conta aberta:
 * multa, juros, de onde vêm as taxas e o que ainda é preciso para pagar.
 */
export function EstimativaGuia({ estimativa, compacta = false }: { estimativa: Estimativa; compacta?: boolean }) {
  if (!estimativa.ok) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="estimativa-guia">
        {estimativa.motivo}
      </p>
    );
  }
  const e = estimativa.encargos;
  return (
    <div className="space-y-1.5 text-sm" data-testid="estimativa-guia">
      <p>
        Para pagar em {formatarData(estimativa.pagamento)}: <strong className="numero valor-sensivel">{formatarMoeda(e.total.toString())}</strong>{" "}
        <span className="text-xs text-muted-foreground">(estimativa)</span>
      </p>
      <details className="text-xs text-muted-foreground" open={!compacta}>
        <summary className="cursor-pointer select-none font-medium text-foreground/80">Como calculamos</summary>
        <dl className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          <dt>Valor da guia</dt>
          <dd className="numero valor-sensivel text-right">{formatarMoeda(e.principal.toString())}</dd>
          <dt>
            Multa: {e.diasAtraso} dia(s) × 0,33% = {pct(e.multaPercentual)}
            {e.multaPercentual.eq(20) ? " (limite de 20%)" : ""}
          </dt>
          <dd className="numero valor-sensivel text-right">{formatarMoeda(e.multa.toString())}</dd>
          <dt>
            Juros:{" "}
            {e.jurosPercentual.isZero()
              ? "pago no mês do vencimento, sem juros"
              : e.mesesSelic.length
                ? `SELIC de ${e.mesesSelic.map(mes).join(", ")} + 1% do mês do pagamento = ${pct(e.jurosPercentual)}`
                : `1% do mês do pagamento = ${pct(e.jurosPercentual)}`}
          </dt>
          <dd className="numero valor-sensivel text-right">{formatarMoeda(e.juros.toString())}</dd>
          <dt className="font-medium text-foreground">Total</dt>
          <dd className="numero valor-sensivel text-right font-medium text-foreground">{formatarMoeda(e.total.toString())}</dd>
        </dl>
        <p className="mt-1.5">
          Regra: Lei 9.430/1996, art. 61 (multa de 0,33% ao dia, até 20%, e juros pela SELIC). Taxas da SELIC: Banco Central. A guia vencida não é aceita
          no banco: para pagar, é preciso a guia nova emitida pela Receita — peça ao escritório.
        </p>
      </details>
    </div>
  );
}
