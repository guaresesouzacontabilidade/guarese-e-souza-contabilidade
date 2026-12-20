"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ExternalLink, X } from "lucide-react";
import { Dialog as D } from "radix-ui";
import { cn } from "@/lib/utils";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";
import { FILTROS_EXTRATO } from "@/lib/financeiro/extrato";

export interface LinhaExtrato {
  id: string;
  tipo: "pagar" | "receber";
  descricao: string;
  contraparte: string | null;
  categoria: string | null;
  conta: string | null;
  competencia: string;
  vencimento: string;
  pagamento: string | null;
  previsto: number;
  baixado: number;
  situacao: string;
  parcela: string | null;
  documento: string | null;
  observacoes: string | null;
  origem: string | null;
}


function situacao(l: LinhaExtrato, hoje: string): { rotulo: string; classe: string } {
  if (l.situacao === "quitado") return { rotulo: l.tipo === "pagar" ? "Pago" : "Recebido", classe: "bg-sucesso-bg text-sucesso-fg" };
  if (l.situacao === "renegociado") return { rotulo: "Renegociado", classe: "bg-muted text-muted-foreground" };
  if (l.vencimento < hoje) return { rotulo: "Vencido", classe: "bg-perigo-bg text-perigo-fg" };
  if (l.situacao === "parcial") return { rotulo: "Parcial", classe: "bg-alerta-bg text-alerta-fg" };
  if (l.vencimento === hoje) return { rotulo: "Vence hoje", classe: "bg-alerta-bg text-alerta-fg" };
  return { rotulo: "Em aberto", classe: "bg-info-bg text-info-fg" };
}

/**
 * Extrato do financeiro: as movimentações com identificação, categoria, data,
 * conta, valor e situação. Filtros rápidos no alto (pelo endereço) e, ao
 * tocar numa linha, os detalhes abrem num painel ao lado, sem sair da tela.
 */
export function ExtratoFinanceiro({
  linhas,
  filtro,
  hrefFiltro,
  base,
  hoje,
}: {
  linhas: LinhaExtrato[];
  filtro: string;
  /** Endereço de cada filtro (mantém os outros filtros da página). */
  hrefFiltro: Record<string, string>;
  base: string;
  hoje: string;
}) {
  const [aberta, setAberta] = React.useState<LinhaExtrato | null>(null);
  return (
    <section aria-labelledby="extrato" className="mb-5 rounded-2xl border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <h2 id="extrato" className="text-[0.95rem] font-semibold text-titulo">
          Extrato e movimentações
        </h2>
        <nav aria-label="Filtros do extrato" className="-mx-1 w-full overflow-x-auto px-1 sm:w-auto">
          <ul className="flex min-w-max gap-1">
            {FILTROS_EXTRATO.map(([valor, rotulo]) => (
              <li key={valor}>
                <Link
                  href={hrefFiltro[valor]}
                  scroll={false}
                  aria-current={filtro === valor ? "true" : undefined}
                  className={cn(
                    "inline-flex h-8 items-center rounded-full border px-3 text-[13px] transition-colors",
                    filtro === valor ? "border-primary bg-secondary font-medium text-secondary-foreground" : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {rotulo}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <div aria-hidden className="hidden grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_6.5rem_minmax(0,1fr)_8.5rem_7.5rem] gap-3 border-b border-border px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground lg:grid">
        <span>Identificação</span>
        <span>Categoria</span>
        <span>Data</span>
        <span>Conta</span>
        <span className="text-right">Valor</span>
        <span className="text-right">Situação</span>
      </div>
      {linhas.length ? (
        <ul className="divide-y divide-border">
          {linhas.map((l) => {
            const s = situacao(l, hoje);
            const entrada = l.tipo === "receber";
            const data = l.situacao === "quitado" && l.pagamento ? l.pagamento : l.vencimento;
            const Seta = entrada ? ArrowDownLeft : ArrowUpRight;
            return (
              <li key={l.id}>
                <button
                  type="button"
                  onClick={() => setAberta(l)}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-left text-sm transition-colors hover:bg-muted/50 sm:px-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_6.5rem_minmax(0,1fr)_8.5rem_7.5rem]"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Seta className={cn("size-4 shrink-0", entrada ? "text-sucesso" : "text-muted-foreground")} aria-label={entrada ? "Entrada" : "Saída"} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-titulo">{l.descricao}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {l.contraparte ?? (entrada ? "Sem cliente" : "Sem fornecedor")}
                        <span className="lg:hidden">
                          {" · "}
                          {formatarData(data)}
                          {l.categoria ? ` · ${l.categoria}` : ""}
                        </span>
                      </span>
                    </span>
                  </span>
                  <span className={cn("text-right font-semibold numero valor-sensivel lg:order-5", entrada ? "text-sucesso" : "text-titulo")}>
                    {entrada ? "+" : "−"}
                    {formatarMoeda(l.previsto)}
                  </span>
                  <span className="hidden truncate text-muted-foreground lg:order-2 lg:block">{l.categoria ?? "Sem categoria"}</span>
                  <span className="hidden numero text-muted-foreground lg:order-3 lg:block">{formatarData(data)}</span>
                  <span className="hidden truncate text-muted-foreground lg:order-4 lg:block">{l.conta ?? "—"}</span>
                  <span className="col-start-2 justify-self-end lg:order-6 lg:col-start-auto">
                    <span className={cn("inline-flex h-6 items-center rounded-md px-2 text-[11px] font-medium", s.classe)}>{s.rotulo}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-5 py-6 text-sm text-muted-foreground">Nenhuma movimentação neste filtro.</p>
      )}
      <footer className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border px-4 py-3 text-sm sm:px-5">
        <Link href={`${base}/receber`} className="font-medium text-primary hover:underline">
          Todas as contas a receber
        </Link>
        <Link href={`${base}/pagar`} className="font-medium text-primary hover:underline">
          Todas as contas a pagar
        </Link>
      </footer>

      <D.Root open={Boolean(aberta)} onOpenChange={(v) => !v && setAberta(null)}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-black/30" />
          <D.Content className="painel-entra fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border bg-card shadow-[var(--shadow-lg)] focus:outline-none">
            {aberta ? (
              <>
                <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{aberta.tipo === "receber" ? "Conta a receber" : "Conta a pagar"}</p>
                    <D.Title className="truncate text-base font-semibold text-titulo">{aberta.descricao}</D.Title>
                    <D.Description className="text-xs text-muted-foreground">{aberta.contraparte ?? "Sem contraparte"}</D.Description>
                  </div>
                  <D.Close className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Fechar">
                    <X className="size-4" />
                  </D.Close>
                </header>
                <div className="flex-1 overflow-y-auto px-5 py-4">
                  <p className={cn("text-[1.75rem] font-semibold tracking-tight numero valor-sensivel", aberta.tipo === "receber" ? "text-sucesso" : "text-titulo")}>
                    {aberta.tipo === "receber" ? "+" : "−"}
                    {formatarMoeda(aberta.previsto)}
                  </p>
                  <p className="mt-1">
                    <span className={cn("inline-flex h-6 items-center rounded-md px-2 text-[11px] font-medium", situacao(aberta, hoje).classe)}>{situacao(aberta, hoje).rotulo}</span>
                  </p>
                  <dl className="mt-5 divide-y divide-border border-y border-border text-sm">
                    {(
                      [
                        ["Categoria", aberta.categoria ?? "Sem categoria"],
                        ["Conta", aberta.conta ?? "—"],
                        ["Competência", formatarData(aberta.competencia)],
                        ["Vencimento", formatarData(aberta.vencimento)],
                        [aberta.tipo === "receber" ? "Recebido em" : "Pago em", aberta.pagamento ? formatarData(aberta.pagamento) : "—"],
                        ["Valor baixado", formatarMoeda(aberta.baixado)],
                        ["Em aberto", formatarMoeda(Math.max(0, aberta.previsto - aberta.baixado))],
                        ["Parcela", aberta.parcela ?? "—"],
                        ["Documento", aberta.documento ?? "—"],
                        ["Origem", aberta.origem ?? "—"],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-4 py-2.5">
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd className={cn("text-right", /Valor|aberto/.test(k) && "numero valor-sensivel")}>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {aberta.observacoes ? <p className="mt-4 whitespace-pre-line text-sm text-muted-foreground">{aberta.observacoes}</p> : null}
                </div>
                <footer className="border-t border-border px-5 py-3">
                  <Link
                    href={`${base}/${aberta.tipo}/${aberta.id}`}
                    className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
                  >
                    <ExternalLink className="size-4" /> Abrir o lançamento completo
                  </Link>
                </footer>
              </>
            ) : null}
          </D.Content>
        </D.Portal>
      </D.Root>
    </section>
  );
}
