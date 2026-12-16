import Link from "next/link";
import { Table, TBody, TFoot, THead, Td, Th, Tr } from "@/components/ui/table";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { cn } from "@/lib/utils";
import type { LinhaDre, ResultadoDre } from "@/lib/relatorios/dre";
import { formatarData } from "@/lib/formatos";
import { GRUPOS_FLUXO, type ResultadoFluxo } from "@/lib/relatorios/fluxo";
import { rotuloMesCurto } from "@/lib/relatorios/periodo";

export function Dinheiro({ v, sinal, forte }: { v: string | number | null | undefined; sinal?: boolean; forte?: boolean }) {
  const d = dec(v ?? 0);
  return (
    <span className={cn("numero whitespace-nowrap", d.isZero() && "text-muted-foreground", sinal && d.lessThan(0) && "text-perigo", forte && "font-semibold")}>
      {d.isZero() ? "—" : formatarMoeda(d)}
    </span>
  );
}

/** Tabela da DRE (com links de detalhamento opcionais). */
export function TabelaDre({
  dre,
  rotuloPeriodo,
  hrefLinha,
  ativa,
}: {
  dre: ResultadoDre;
  rotuloPeriodo: string;
  hrefLinha?: (chave: string) => string;
  ativa?: string | null;
}) {
  const varios = dre.meses.length > 1;
  const colunas = (varios ? dre.meses.length : 0) + 3;
  // Regime de caixa: a lista das vendas antigas recebidas vai logo depois das formas da conta
  const antigasPorConta = new Map<string, NonNullable<ResultadoDre["recebimentosAntigos"]>>();
  for (const a of dre.recebimentosAntigos ?? []) antigasPorConta.set(a.categoria_id, [...(antigasPorConta.get(a.categoria_id) ?? []), a]);
  const fimDaConta = (l: LinhaDre, proxima: LinhaDre | undefined) =>
    !!l.categoria_id && l.tipo !== "total" && !(proxima?.tipo === "forma" && proxima.categoria_id === l.categoria_id) && antigasPorConta.has(l.categoria_id);
  return (
    <Table className="min-w-[640px]">
      <THead>
        <tr>
          <Th className="sticky left-0 z-10 min-w-64 bg-muted">Descrição</Th>
          {varios
            ? dre.meses.map((m) => (
                <Th key={m} className="text-right">
                  {rotuloMesCurto(m)}
                </Th>
              ))
            : null}
          <Th className="text-right">{varios ? "Total" : rotuloPeriodo}</Th>
          <Th className="text-right" title="Participação sobre a receita bruta">
            % receita
          </Th>
        </tr>
      </THead>
      <TBody>
        {dre.linhas.map((l, i) => {
          const href = hrefLinha && l.tipo !== "total" ? hrefLinha(l.chave) : null;
          const destaque = l.chave === ativa;
          const forma = l.tipo === "forma";
          const antigas = fimDaConta(l, dre.linhas[i + 1]) ? antigasPorConta.get(l.categoria_id!)! : null;
          return [
            <Tr key={l.chave} className={cn(l.tipo === "total" && "bg-muted/60", l.destaque && "bg-bege/70", destaque && "bg-info-bg")}>
              <Td
                className={cn(
                  "sticky left-0 z-10",
                  destaque ? "bg-info-bg" : l.destaque ? "bg-bege" : l.tipo === "total" ? "bg-muted" : forma ? "bg-muted/40" : "bg-card",
                  l.nivel === 1 && "pl-8 text-sm",
                  forma && "pl-14 text-sm text-muted-foreground",
                  l.tipo !== "categoria" && !forma && "font-semibold",
                  l.destaque && "text-titulo",
                )}
              >
                {forma ? <span aria-hidden="true">↳ </span> : null}
                {href ? (
                  <Link href={href} scroll={false} className="hover:underline">
                    {l.rotulo}
                  </Link>
                ) : (
                  l.rotulo
                )}
                {l.divisao ? (
                  <span className="block pl-4 text-xs font-normal">
                    {dec(l.divisao.periodo).isZero()
                      ? "todo de vendas antigas"
                      : `vendas do período ${formatarMoeda(l.divisao.periodo)} · vendas antigas ${formatarMoeda(l.divisao.antigas)}`}
                  </span>
                ) : null}
              </Td>
              {varios
                ? dre.meses.map((m) => (
                    <Td key={m} className={cn("text-right text-sm", forma && "bg-muted/40 text-muted-foreground")}>
                      <Dinheiro v={l.valores[m]} sinal forte={l.tipo !== "categoria" && !forma} />
                    </Td>
                  ))
                : null}
              <Td className={cn("text-right", forma && "bg-muted/40 text-sm")}>
                <Dinheiro v={l.total} sinal forte={!forma} />
              </Td>
              <Td className={cn("text-right text-sm text-muted-foreground numero", forma && "bg-muted/40")}>
                {l.percentual === null ? "" : `${l.percentual.toFixed(1).replace(".", ",")}%`}
              </Td>
            </Tr>,
            antigas ? <LinhaVendasAntigas key={`${l.chave}:antigas`} antigas={antigas} colunas={colunas} /> : null,
          ];
        })}
      </TBody>
    </Table>
  );
}

/** Lista (abre e fecha) dos recebimentos de vendas antigas de uma conta, na DRE de caixa. */
function LinhaVendasAntigas({ antigas, colunas }: { antigas: NonNullable<ResultadoDre["recebimentosAntigos"]>; colunas: number }) {
  const total = antigas.reduce((t, a) => t.plus(dec(a.valor)), dec(0));
  return (
    <tr className="border-b bg-alerta-bg/40">
      <td colSpan={colunas} className="px-3 pb-3 pt-1 sm:pl-14">
        <details open={antigas.length <= 15}>
          <summary className="cursor-pointer py-1 text-sm font-semibold">
            Recebimentos de vendas antigas — {antigas.length} {antigas.length === 1 ? "parcela" : "parcelas"}, {formatarMoeda(total)}{" "}
            <span className="font-normal text-muted-foreground">(já somados nas formas acima)</span>
          </summary>
          <div className="mt-1 overflow-x-auto rounded-md border bg-card">
            <table className="w-full min-w-[560px] text-xs">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="px-2 py-1.5 font-medium">Recebido em</th>
                  <th className="px-2 py-1.5 font-medium">Venda</th>
                  <th className="px-2 py-1.5 font-medium">Cliente</th>
                  <th className="px-2 py-1.5 font-medium">Vencimento</th>
                  <th className="px-2 py-1.5 font-medium">Forma</th>
                  <th className="px-2 py-1.5 text-right font-medium">Valor</th>
                </tr>
              </thead>
              <tbody>
                {antigas.map((a, i) => (
                  <tr key={`${a.lancamento_id}-${i}`} className="border-b last:border-0">
                    <td className="whitespace-nowrap px-2 py-1">{formatarData(a.data)}</td>
                    <td className="max-w-[16rem] truncate px-2 py-1">{a.descricao}</td>
                    <td className="max-w-[12rem] truncate px-2 py-1">{a.cliente ?? "—"}</td>
                    <td className="whitespace-nowrap px-2 py-1">{a.vencimento ? formatarData(a.vencimento) : "—"}</td>
                    <td className="whitespace-nowrap px-2 py-1">{a.forma}</td>
                    <td className="whitespace-nowrap px-2 py-1 text-right numero">{formatarMoeda(a.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </td>
    </tr>
  );
}

/** Tabela do fluxo de caixa realizado por mês. */
export function TabelaFluxo({ fluxo }: { fluxo: ResultadoFluxo }) {
  const grupos = Object.keys(GRUPOS_FLUXO).filter((g) => fluxo.meses.some((m) => m.porGrupo[g]));
  const temAbertura = fluxo.meses.some((m) => !dec(m.abertura).isZero());
  const varios = fluxo.meses.length > 1;
  const soma = (l: string[]) => l.reduce((t, v) => t.plus(dec(v)), dec(0)).toFixed(2);
  return (
    <Table className="min-w-[560px]">
      <THead>
        <tr>
          <Th className="sticky left-0 z-10 min-w-56 bg-muted">Movimento</Th>
          {fluxo.meses.map((m) => (
            <Th key={m.mes} className="text-right">
              {rotuloMesCurto(m.mes)}
            </Th>
          ))}
          {varios ? <Th className="text-right">Total</Th> : null}
        </tr>
      </THead>
      <TBody>
        <Tr className="bg-muted/50">
          <Td className="sticky left-0 z-10 bg-muted font-semibold">Saldo no início</Td>
          {fluxo.meses.map((m) => (
            <Td key={m.mes} className="text-right">
              <Dinheiro v={m.saldoInicial} sinal forte />
            </Td>
          ))}
          {varios ? <Td /> : null}
        </Tr>
        {grupos.flatMap((g) =>
          (["entradas", "saidas"] as const).map((lado) => {
            const valores = fluxo.meses.map((m) => m.porGrupo[g]?.[lado] ?? "0");
            if (valores.every((v) => dec(v).isZero())) return null;
            return (
              <Tr key={`${g}-${lado}`}>
                <Td className="sticky left-0 z-10 bg-card text-sm">
                  <span className="font-medium">{GRUPOS_FLUXO[g]}</span> — {lado === "entradas" ? "entradas" : "saídas"}
                </Td>
                {valores.map((v, i) => (
                  <Td key={fluxo.meses[i].mes} className={cn("text-right text-sm", lado === "entradas" ? "text-sucesso" : "text-perigo")}>
                    <Dinheiro v={v} />
                  </Td>
                ))}
                {varios ? (
                  <Td className={cn("text-right text-sm", lado === "entradas" ? "text-sucesso" : "text-perigo")}>
                    <Dinheiro v={soma(valores)} />
                  </Td>
                ) : null}
              </Tr>
            );
          }),
        )}
        {temAbertura ? (
          <Tr>
            <Td className="sticky left-0 z-10 bg-card text-sm">Saldo inicial de contas cadastradas</Td>
            {fluxo.meses.map((m) => (
              <Td key={m.mes} className="text-right text-sm">
                <Dinheiro v={m.abertura} />
              </Td>
            ))}
            {varios ? <Td /> : null}
          </Tr>
        ) : null}
      </TBody>
      <TFoot>
        <Tr>
          <Td className="sticky left-0 z-10 bg-muted">Geração de caixa (entradas − saídas)</Td>
          {fluxo.meses.map((m) => (
            <Td key={m.mes} className="text-right">
              <Dinheiro v={dec(m.entradas).minus(m.saidas).toFixed(2)} sinal />
            </Td>
          ))}
          {varios ? (
            <Td className="text-right">
              <Dinheiro v={fluxo.total.geracao} sinal />
            </Td>
          ) : null}
        </Tr>
        <Tr>
          <Td className="sticky left-0 z-10 bg-muted">Saldo no fim</Td>
          {fluxo.meses.map((m) => (
            <Td key={m.mes} className="text-right">
              <Dinheiro v={m.saldoFinal} sinal />
            </Td>
          ))}
          {varios ? <Td /> : null}
        </Tr>
      </TFoot>
    </Table>
  );
}
