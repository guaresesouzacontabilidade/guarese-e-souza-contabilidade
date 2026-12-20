"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BedDouble,
  CalendarDays,
  CalendarPlus,
  FilePen,
  MessagesSquare,
  PackageCheck,
  PawPrint,
  ReceiptText,
  Route,
  Scale,
  Settings2,
  ShoppingCart,
  Truck,
  Upload,
} from "lucide-react";
import { Popover, PopoverConteudo, PopoverGatilho } from "@/components/ui/menu";
import { usePreferencia } from "@/components/layout/preferencias";

const ICONES = {
  receita: ArrowDownToLine,
  despesa: ArrowUpFromLine,
  venda: ShoppingCart,
  "nota-produto": PackageCheck,
  "nota-servico": ReceiptText,
  cte: Route,
  carregamentos: Truck,
  enviar: Upload,
  contador: MessagesSquare,
  agenda: CalendarDays,
  reserva: CalendarPlus,
  hotel: BedDouble,
  clinica: PawPrint,
  "agenda-clinica": CalendarPlus,
  processos: Scale,
  "documento-adv": FilePen,
} as const;

export interface Atalho {
  id: keyof typeof ICONES;
  rotulo: string;
  href: string;
}

const SEM_ESCOLHA: string[] | null = null;

/**
 * Atalhos do painel do empresário: a pessoa escolhe quais aparecem (guardado
 * neste aparelho). A lista de opções já vem filtrada pelo servidor: só o que
 * o acesso e as ferramentas ligadas permitem.
 */
export function AtalhosPainel({ opcoes, padrao }: { opcoes: Atalho[]; padrao: string[] }) {
  const [escolha, setEscolha] = usePreferencia<string[] | null>("atalhos-painel", SEM_ESCOLHA);
  const ids = (escolha ?? padrao).filter((id) => opcoes.some((o) => o.id === id));
  const visiveis = ids.map((id) => opcoes.find((o) => o.id === id)!).filter(Boolean);
  const alternar = (id: string) => setEscolha((atual) => {
    const base = (atual ?? padrao).filter((x) => opcoes.some((o) => o.id === x));
    return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
  });
  if (!opcoes.length) return null;
  return (
    <nav aria-label="Atalhos escolhidos" className="flex items-start gap-2">
      <div className="-mx-3 min-w-0 flex-1 overflow-x-auto px-3 [contain:inline-size] sm:mx-0 sm:px-0 sm:[contain:none]">
        <ul className="flex min-w-max gap-2 sm:min-w-0 sm:flex-wrap">
          {visiveis.map((a) => {
            const Icone = ICONES[a.id];
            return (
              <li key={a.id}>
                <Link
                  href={a.href}
                  className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                >
                  <Icone className="size-4 text-primary" strokeWidth={1.75} aria-hidden />
                  {a.rotulo}
                </Link>
              </li>
            );
          })}
          {!visiveis.length ? <li className="flex h-9 items-center text-sm text-muted-foreground">Nenhum atalho escolhido.</li> : null}
        </ul>
      </div>
      <Popover>
        <PopoverGatilho asChild>
          <button
            type="button"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Personalizar atalhos"
          >
            <Settings2 className="size-4" /> <span className="hidden sm:inline">Personalizar</span>
          </button>
        </PopoverGatilho>
        <PopoverConteudo align="end" className="w-72 p-2">
          <p className="px-2 pb-1.5 pt-1 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">Atalhos do painel</p>
          <ul>
            {opcoes.map((o) => {
              const Icone = ICONES[o.id];
              const marcado = ids.includes(o.id);
              return (
                <li key={o.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-muted">
                    <input type="checkbox" checked={marcado} onChange={() => alternar(o.id)} className="size-4 accent-[var(--primary)]" />
                    <Icone className="size-4 text-muted-foreground" aria-hidden />
                    {o.rotulo}
                  </label>
                </li>
              );
            })}
          </ul>
          {escolha ? (
            <button type="button" onClick={() => setEscolha(null)} className="mt-1 w-full rounded-lg px-2 py-1.5 text-left text-xs text-primary hover:bg-muted">
              Voltar aos atalhos padrão
            </button>
          ) : null}
        </PopoverConteudo>
      </Popover>
    </nav>
  );
}
