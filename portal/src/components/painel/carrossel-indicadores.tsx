"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatarMoeda } from "@/lib/dinheiro";
import { Folha } from "@/components/ui/dialog";
import { usePreferencia } from "@/components/layout/preferencias";

export interface Indicador {
  id: string;
  rotulo: string;
  /** null = sem dado (diferente de zero). */
  valor: number | null;
  /** O que o número é (ex.: "notas de saída emitidas"). */
  detalhe: string;
  periodo: string;
  variacao?: { pct: number; melhor: boolean } | null;
  href?: string;
  /** Mostra o sinal e o vermelho quando negativo (resultado). */
  sinal?: boolean;
}

const SEM_ESCOLHA: string[] | null = null;

/**
 * Resumo financeiro do celular: um indicador por vez, deslizando para o lado
 * (com os pontos de posição e as setas para quem não usa gestos). A pessoa
 * escolhe quais aparecem e em que ordem; faturamento, saldo e resultado ficam
 * sempre identificados pelo nome e pelo que cada um mede.
 */
export function CarrosselIndicadores({ indicadores, padrao }: { indicadores: Indicador[]; padrao: string[] }) {
  const [escolha, setEscolha] = usePreferencia<string[] | null>("indicadores-celular", SEM_ESCOLHA);
  const [atual, setAtual] = React.useState(0);
  const [editar, setEditar] = React.useState(false);
  const trilho = React.useRef<HTMLUListElement>(null);
  const ids = (escolha ?? padrao).filter((id) => indicadores.some((i) => i.id === id));
  const lista = ids.map((id) => indicadores.find((i) => i.id === id)!);
  const n = lista.length;
  const posicao = Math.min(atual, Math.max(0, n - 1));

  const ir = (i: number) => {
    const el = trilho.current?.children[i] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  };
  const aoRolar = () => {
    const t = trilho.current;
    if (!t || !t.children.length) return;
    const largura = (t.children[0] as HTMLElement).offsetWidth + 12;
    setAtual(Math.round(t.scrollLeft / largura));
  };
  const mover = (id: string, delta: number) =>
    setEscolha(() => {
      const base = [...ids];
      const i = base.indexOf(id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= base.length) return base;
      [base[i], base[j]] = [base[j], base[i]];
      return base;
    });
  const alternar = (id: string) => setEscolha(() => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <section aria-roledescription="carrossel" aria-label="Resumo financeiro" className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-[0.95rem] font-semibold text-titulo">Resumo financeiro</h2>
        <button type="button" onClick={() => setEditar(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground active:bg-muted">
          <SlidersHorizontal className="size-4" /> Personalizar
        </button>
      </div>
      {n ? (
        <>
          <ul ref={trilho} onScroll={aoRolar} className="-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-3 px-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {lista.map((ind, i) => {
              const conteudo = (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {ind.rotulo} · <span className="font-normal">{ind.periodo}</span>
                  </p>
                  <p className={cn("mt-2 text-[2rem] font-semibold leading-none tracking-tight numero", ind.valor == null ? "text-muted-foreground" : ind.sinal && ind.valor < 0 ? "text-perigo" : "text-titulo")}>
                    {ind.valor == null ? "Sem dados" : <span className="valor-sensivel">{formatarMoeda(ind.valor)}</span>}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">{ind.detalhe}</p>
                  {ind.variacao ? (
                    <p className={cn("mt-1.5 text-xs font-medium", ind.variacao.melhor ? "text-sucesso" : "text-perigo")}>
                      {ind.variacao.pct > 0 ? "▲" : ind.variacao.pct < 0 ? "▼" : "="} {Math.abs(ind.variacao.pct)}% <span className="font-normal text-muted-foreground">vs. período anterior</span>
                    </p>
                  ) : null}
                  {ind.href ? <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary">Ver detalhes <ChevronRight className="size-4" /></span> : null}
                </>
              );
              return (
                <li key={ind.id} className="w-[86%] shrink-0 snap-start" aria-roledescription="slide" aria-label={`${i + 1} de ${n}: ${ind.rotulo}`}>
                  {ind.href ? (
                    <Link href={ind.href} className="block h-full rounded-[1.25rem] border border-border bg-card p-5 active:bg-muted/50">
                      {conteudo}
                    </Link>
                  ) : (
                    <div className="h-full rounded-[1.25rem] border border-border bg-card p-5">{conteudo}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => ir(Math.max(0, posicao - 1))} disabled={posicao === 0} aria-label="Indicador anterior" className="grid size-9 place-items-center rounded-full text-muted-foreground disabled:opacity-30">
              <ChevronLeft className="size-5" />
            </button>
            <div className="flex items-center gap-1.5" aria-hidden>
              {lista.map((ind, i) => (
                <span key={ind.id} className={cn("h-1.5 rounded-full transition-all duration-200", i === posicao ? "w-5 bg-primary" : "w-1.5 bg-border")} />
              ))}
            </div>
            <button type="button" onClick={() => ir(Math.min(n - 1, posicao + 1))} disabled={posicao >= n - 1} aria-label="Próximo indicador" className="grid size-9 place-items-center rounded-full text-muted-foreground disabled:opacity-30">
              <ChevronRight className="size-5" />
            </button>
          </div>
          <p className="sr-only" aria-live="polite">
            {lista[posicao] ? `${posicao + 1} de ${n}: ${lista[posicao].rotulo}` : ""}
          </p>
        </>
      ) : (
        <p className="rounded-[1.25rem] border border-border bg-card p-5 text-sm text-muted-foreground">Nenhum indicador escolhido. Toque em Personalizar.</p>
      )}

      <Folha aberto={editar} aoMudar={setEditar} titulo="Indicadores do resumo">
        <p className="px-5 pb-2 text-sm text-muted-foreground">Escolha quais aparecem e a ordem.</p>
        <ul className="px-3 pb-2">
          {[...lista, ...indicadores.filter((i) => !ids.includes(i.id))].map((ind) => {
            const marcado = ids.includes(ind.id);
            const i = ids.indexOf(ind.id);
            return (
              <li key={ind.id} className="flex items-center gap-1">
                <label className="flex min-h-12 flex-1 items-center gap-3 rounded-lg px-2 text-[15px]">
                  <input type="checkbox" checked={marcado} onChange={() => alternar(ind.id)} className="size-5 accent-[var(--primary)]" />
                  {ind.rotulo}
                </label>
                {marcado ? (
                  <>
                    <button type="button" onClick={() => mover(ind.id, -1)} disabled={i === 0} aria-label={`Subir ${ind.rotulo}`} className="grid size-10 place-items-center rounded-lg text-muted-foreground disabled:opacity-30">
                      <ArrowUp className="size-4" />
                    </button>
                    <button type="button" onClick={() => mover(ind.id, 1)} disabled={i === ids.length - 1} aria-label={`Descer ${ind.rotulo}`} className="grid size-10 place-items-center rounded-lg text-muted-foreground disabled:opacity-30">
                      <ArrowDown className="size-4" />
                    </button>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className="flex gap-2 px-5 pb-2">
          {escolha ? (
            <button type="button" onClick={() => setEscolha(null)} className="h-11 flex-1 rounded-[10px] border border-border text-sm font-medium">
              Voltar ao padrão
            </button>
          ) : null}
          <button type="button" onClick={() => setEditar(false)} className="h-11 flex-1 rounded-[10px] bg-primary text-sm font-medium text-primary-foreground">
            Pronto
          </button>
        </div>
      </Folha>
    </section>
  );
}
