"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight, MoreHorizontal, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Folha } from "@/components/ui/dialog";
import { grupoAtivo, type GrupoMenu } from "./navegacao";
import { MarcadorNavegacao } from "./navegacao-pendente";
import type { AcaoContexto } from "./acoes-contexto";

/** Rótulos curtos das abas do celular. */
const ABA_CURTA: Record<string, string> = {
  inicio: "Início",
  visao: "Início",
  empresas: "Empresas",
  prazos: "Prazos",
  atendimento: "Atendimento",
  loja: "Vendas",
  os: "Serviços",
  hotel: "Hotel",
  veterinaria: "Clínica",
  fisioterapia: "Clínica",
  advocacia: "Escritório",
  notas: "Notas",
  documentos: "Documentos",
  pagamentos: "Pagamentos",
  financeiro: "Financeiro",
};

/** Toque com resposta no aparelho (quando o aparelho permite). */
function vibrar() {
  try {
    navigator.vibrate?.(8);
  } catch {
    /* sem vibração */
  }
}

/** Abas do celular: Início, o dinheiro e os documentos (ou o que a pessoa usa no lugar) e "Mais". */
export function abasDoCelular(grupos: GrupoMenu[], escritorio: boolean): GrupoMenu[] {
  const achar = (ids: string[]) => ids.map((id) => grupos.find((g) => g.id === id)).find((g): g is GrupoMenu => Boolean(g));
  const lista = escritorio
    ? ["visao", "empresas", "prazos", "atendimento"].map((id) => grupos.find((g) => g.id === id))
    : [
        achar(["inicio"]),
        achar(["financeiro", "loja", "os", "veterinaria", "fisioterapia", "hotel", "advocacia", "notas", "pagamentos"]),
        achar(["documentos", "pagamentos", "notas"]),
      ];
  return lista.filter((g, i, l): g is GrupoMenu => Boolean(g) && l.indexOf(g) === i);
}

/**
 * Navegação do celular: uma cápsula flutuante de vidro com as abas principais
 * (o indicador desliza até a aba aberta) e, ao lado, o botão redondo de "+",
 * que abre a folha de ações rápidas. "Mais" abre o menu completo. A cápsula
 * respeita a área segura do iPhone e do Android, e a página ganha espaço no
 * pé para nada ficar escondido atrás dela.
 */
export function BarraInferior({
  grupos,
  escritorio,
  caminho,
  acoes,
  abrirMenu,
}: {
  grupos: GrupoMenu[];
  escritorio: boolean;
  caminho: string;
  acoes: AcaoContexto[];
  abrirMenu: () => void;
}) {
  const [folha, setFolha] = React.useState(false);
  const abas = abasDoCelular(grupos, escritorio);
  if (abas.length < 2) return null;
  const ativo = grupoAtivo(caminho, grupos);
  const indice = abas.findIndex((g) => g === ativo);
  const n = abas.length + 1;

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-center gap-2.5 px-3 pb-[calc(env(safe-area-inset-bottom)+0.625rem)] lg:hidden nao-imprimir">
        <nav
          aria-label="Atalhos"
          className="casca-rodape pointer-events-auto relative flex h-[3.75rem] min-w-0 max-w-[24rem] flex-1 items-stretch rounded-full border border-[color:var(--vidro-borda)] bg-[var(--vidro-barra)] p-1.5 shadow-[0_10px_30px_-12px_rgb(16_24_40/0.45),inset_0_1px_0_rgb(255_255_255/0.35)] backdrop-blur-xl backdrop-saturate-150"
        >
          {/* Indicador que desliza até a aba aberta */}
          <span
            aria-hidden
            className={cn(
              "absolute bottom-1.5 left-1.5 top-1.5 rounded-full bg-primary/12 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] dark:bg-primary/18",
              indice < 0 && "opacity-0",
            )}
            style={{ width: `calc((100% - 0.75rem) / ${n})`, transform: `translateX(${Math.max(indice, 0) * 100}%)` }}
          />
          {abas.map((g, i) => {
            const Icone = g.icone;
            const atual = i === indice;
            return (
              <Link
                key={g.id}
                href={g.itens[0].href}
                onClick={vibrar}
                aria-current={atual ? "page" : undefined}
                className={cn(
                  "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] tracking-tight transition-colors",
                  atual ? "font-semibold text-primary" : "text-muted-foreground",
                )}
              >
                <Icone className="size-5" strokeWidth={atual ? 2 : 1.75} />
                <span className="max-w-full truncate px-0.5">{ABA_CURTA[g.id] ?? g.rotulo}</span>
                <MarcadorNavegacao />
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => {
              vibrar();
              abrirMenu();
            }}
            className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] tracking-tight text-muted-foreground"
          >
            <MoreHorizontal className="size-5" strokeWidth={1.75} />
            Mais
          </button>
        </nav>
        {acoes.length ? (
          <button
            type="button"
            aria-label="Ações rápidas"
            aria-haspopup="dialog"
            onClick={() => {
              vibrar();
              setFolha(true);
            }}
            className="pointer-events-auto grid size-[3.75rem] shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_10px_24px_-10px_rgb(0_61_43/0.7)] transition-transform duration-150 active:scale-95"
          >
            <Plus className="size-6" />
          </button>
        ) : null}
      </div>
      <Folha aberto={folha} aoMudar={setFolha} titulo="Ações rápidas">
        <ul className="divide-y divide-border px-2 pb-2">
          {acoes.map((a) => {
            const Icone = a.icone;
            return (
              <li key={a.href}>
                <Link href={a.href} onClick={() => setFolha(false)} className="flex h-14 items-center gap-3.5 rounded-lg px-3 text-[15px] active:bg-muted">
                  <Icone className="size-5 text-primary" strokeWidth={1.75} />
                  <span className="flex-1">{a.rotulo}</span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Folha>
    </>
  );
}
