import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Peças dos painéis no estilo de livro contábil: faixa de números com réguas
 * finas, lista de prioridades com a ação de cada uma, seções com título e
 * linhas "rótulo ........ valor". Usam só as cores do tema (funcionam em todos
 * os temas; o Catarinense Premium é o que mais aproveita).
 */

type Tom = "neutro" | "sucesso" | "alerta" | "perigo" | "info";

const TEXTO_TOM: Record<Tom, string> = {
  neutro: "text-titulo",
  sucesso: "text-sucesso",
  alerta: "text-alerta",
  perigo: "text-perigo",
  info: "text-info",
};
const FUNDO_TOM: Record<Tom, string> = {
  neutro: "bg-muted-foreground/50",
  sucesso: "bg-sucesso",
  alerta: "bg-alerta",
  perigo: "bg-perigo",
  info: "bg-info",
};

/** Marca pequena de referência (ex.: a competência de trabalho), com o filete dourado do tema. */
export function Carimbo({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center border-l-2 pl-2 text-[11px] font-semibold uppercase leading-tight tracking-[0.08em] [border-color:var(--ouro,var(--primary))] text-[color:var(--ouro-texto,var(--muted-foreground))]",
        className,
      )}
    >
      {children}
    </span>
  );
}

export interface CelulaResumo {
  rotulo: string;
  valor: React.ReactNode;
  detalhe?: React.ReactNode;
  href?: string;
  /** Destaca o número (ex.: atrasos) */
  alerta?: boolean;
}

/** Linha compacta de indicadores: os números do dia numa faixa só, separados por réguas finas (sem um cartão por número). */
export function FaixaResumo({ celulas, rotulo }: { celulas: CelulaResumo[]; rotulo: string }) {
  const colunas = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-5", 6: "lg:grid-cols-6" }[celulas.length] ?? "lg:grid-cols-5";
  return (
    <section aria-label={rotulo} className={cn("grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-3", colunas)}>
      {celulas.map((c) => {
        const corpo = (
          <>
            <span className="block text-xs font-medium text-muted-foreground">{c.rotulo}</span>
            <span className={cn("mt-1.5 block text-[1.5rem] font-semibold leading-none tracking-tight numero", c.alerta ? "text-perigo" : "text-titulo")}>{c.valor}</span>
            {c.detalhe ? <span className="mt-1.5 block text-xs text-muted-foreground">{c.detalhe}</span> : null}
          </>
        );
        return c.href ? (
          <Link key={c.rotulo} href={c.href} className="block bg-card px-4 py-3.5 transition-colors hover:bg-muted/60 sm:px-5">
            {corpo}
          </Link>
        ) : (
          <div key={c.rotulo} className="bg-card px-4 py-3.5 sm:px-5">
            {corpo}
          </div>
        );
      })}
      {/* Completa a última linha no celular (número ímpar de células) */}
      {celulas.length % 2 ? <div aria-hidden className="bg-card sm:hidden" /> : null}
    </section>
  );
}

export interface Prioridade {
  quantidade: number;
  titulo: string;
  detalhe?: string;
  /** Prazo mais urgente do grupo (ex.: "venceu há 12 dias"). */
  prazo?: string;
  /** Quem cuida, quando há uma pessoa só ou uma principal. */
  responsavel?: string;
  href: string;
  acao: string;
  tom: Exclude<Tom, "neutro" | "sucesso">;
}

/** "Precisa da sua atenção": quantidade, o que é, o prazo, quem cuida e o botão que leva à tela já filtrada. */
export function ListaPrioridades({ itens, vazio }: { itens: Prioridade[]; vazio: string }) {
  if (!itens.length) {
    return <p className="rounded-2xl border border-border bg-card px-4 py-4 text-sm text-sucesso-fg">{vazio}</p>;
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div aria-hidden className="hidden grid-cols-[3.5rem_minmax(0,1fr)_8.5rem_11rem_10rem] gap-4 border-b border-border px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground md:grid">
        <span className="text-right">Qtde.</span>
        <span>Assunto</span>
        <span>Prazo</span>
        <span>Responsável</span>
        <span />
      </div>
      <ol className="divide-y divide-border">
        {itens.map((p) => (
          <li key={p.titulo} className="relative grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-3 py-3 sm:px-4 md:grid-cols-[3.5rem_minmax(0,1fr)_8.5rem_11rem_10rem] md:gap-x-4">
            <span aria-hidden className={cn("absolute inset-y-3 left-0 w-[3px] rounded-r-full", FUNDO_TOM[p.tom])} />
            <span className={cn("text-right text-xl font-semibold tracking-tight numero", TEXTO_TOM[p.tom])}>{p.quantidade}</span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-titulo">{p.titulo}</span>
              {p.detalhe ? <span className="block text-xs text-muted-foreground">{p.detalhe}</span> : null}
            </span>
            <span className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground md:contents">
              <span className={cn("md:text-[13px]", p.prazo && p.tom === "perigo" && "text-perigo")}>
                <span className="md:hidden">Prazo: </span>
                {p.prazo ?? "—"}
              </span>
              <span className="truncate md:text-[13px] md:text-foreground">
                <span className="md:hidden">Responsável: </span>
                {p.responsavel ?? "—"}
              </span>
            </span>
            <Link
              href={p.href}
              className="col-start-2 inline-flex h-8 w-fit items-center gap-1.5 justify-self-start whitespace-nowrap rounded-lg border border-input px-3 text-xs font-medium text-foreground transition-colors hover:border-primary hover:text-primary md:col-start-auto md:justify-self-end"
            >
              {p.acao}
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Seção do painel: título, um atalho em texto à direita e o conteúdo, numa superfície só. */
export function Secao({
  titulo,
  subtitulo,
  href,
  rotuloLink = "Abrir",
  className,
  children,
}: {
  titulo: string;
  subtitulo?: React.ReactNode;
  href?: string;
  rotuloLink?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-2xl border border-border bg-card", className)}>
      <header className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-[0.95rem] font-semibold leading-tight text-titulo">{titulo}</h2>
          {subtitulo ? <p className="mt-0.5 text-xs text-muted-foreground">{subtitulo}</p> : null}
        </div>
        {href ? (
          <Link href={href} className="shrink-0 text-xs font-medium text-primary underline-offset-4 hover:underline">
            {rotuloLink}
          </Link>
        ) : null}
      </header>
      <div className="flex flex-1 flex-col gap-3 px-4 py-3 sm:px-5 sm:py-4">{children}</div>
    </section>
  );
}

/** Barra fina de andamento com a legenda "x de y" e o percentual. */
export function Andamento({ feito, total, rotulo, legenda }: { feito: number; total: number; rotulo: string; legenda: string }) {
  const pct = total ? Math.round((100 * feito) / total) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm text-muted-foreground">{legenda}</p>
        <p className="text-sm font-semibold numero text-titulo">{total ? `${pct}%` : "—"}</p>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={rotulo} aria-valuemin={0} aria-valuemax={total} aria-valuenow={feito}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Linhas "rótulo ........ valor" (com link opcional e tom no valor). */
export function Linhas({ itens }: { itens: { rotulo: React.ReactNode; valor: React.ReactNode; href?: string; tom?: Tom; detalhe?: React.ReactNode }[] }) {
  return (
    <ul className="-my-1 divide-y divide-border text-sm">
      {itens.map((i, n) => {
        const conteudo = (
          <>
            <span className="min-w-0 flex-1 truncate text-foreground">
              {i.rotulo}
              {i.detalhe ? <span className="block truncate text-xs text-muted-foreground">{i.detalhe}</span> : null}
            </span>
            <span className={cn("shrink-0 font-semibold numero", TEXTO_TOM[i.tom ?? "neutro"])}>{i.valor}</span>
          </>
        );
        return (
          <li key={n}>
            {i.href ? (
              <Link href={i.href} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-muted">
                {conteudo}
              </Link>
            ) : (
              <div className="flex items-center gap-3 py-2">{conteudo}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
