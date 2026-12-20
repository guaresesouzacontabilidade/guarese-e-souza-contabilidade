"use client";

import * as React from "react";
import Link from "next/link";
import { Search, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { filtrarLista } from "@/lib/busca";
import { useMenuAtual } from "./contexto-menu";
import { LISTA_VAZIA, usePreferencia } from "./preferencias";
import type { ItemMenu } from "./navegacao";

/**
 * "Todos os serviços": cada módulo que a pessoa pode usar na empresa (o mesmo
 * menu, já filtrado pelas permissões e pelas ferramentas ligadas), com busca
 * e favoritos. No celular é a porta para tudo o que não está na barra de baixo.
 */
export function TodosServicos() {
  const { grupos, empresa, contadores } = useMenuAtual();
  const [busca, setBusca] = React.useState("");
  const [favoritos, setFavoritos] = usePreferencia<string[]>("favoritos:empresa", LISTA_VAZIA);
  if (!empresa) return null;
  const base = `/e/${empresa.id}`;
  const chave = (i: ItemMenu) => (i.href.startsWith(base) ? `@${i.href.slice(base.length)}` : i.href);
  const todos = grupos.flatMap((g) => g.itens.map((i) => ({ ...i, grupo: g.rotulo })));
  const favs = favoritos.map((c) => todos.find((i) => chave(i) === c)).filter((i): i is (typeof todos)[number] => Boolean(i));
  const termo = busca.trim();
  const achados = termo ? filtrarLista(todos, termo, (i) => [i.rotulo, i.grupo]) : null;

  const linha = (i: (typeof todos)[number], prefixo = "") => {
    const Icone = i.icone;
    const fav = favoritos.includes(chave(i));
    return (
      <li key={`${prefixo}${i.href}`} className="flex items-center">
        <Link href={i.href} className="flex min-h-12 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-[15px] hover:bg-muted active:bg-muted">
          <Icone className="size-5 shrink-0 text-primary" strokeWidth={1.75} />
          <span className="min-w-0 flex-1">
            <span className="block">{i.rotulo}</span>
            {termo ? <span className="block text-xs text-muted-foreground">{i.grupo}</span> : null}
          </span>
          {contadores[i.href] ? <span className="rounded-full bg-muted px-2 text-xs font-medium tabular-nums">{contadores[i.href]}</span> : null}
        </Link>
        <button
          type="button"
          onClick={() => setFavoritos((l) => (l.includes(chave(i)) ? l.filter((x) => x !== chave(i)) : [...l, chave(i)].slice(-8)))}
          aria-pressed={fav}
          aria-label={fav ? "Tirar dos favoritos" : "Fixar nos favoritos"}
          title={`${fav ? "Tirar" : "Fixar"} ${i.rotulo} ${fav ? "dos" : "nos"} favoritos`}
          className={cn("grid size-11 shrink-0 place-items-center rounded-lg", fav ? "text-primary" : "text-muted-foreground/60 hover:text-foreground")}
        >
          <Star className={cn("size-4", fav && "fill-current")} />
        </button>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[1.5rem] font-semibold tracking-tight text-titulo">Todos os serviços</h1>
        <p className="mt-1 text-sm text-muted-foreground">Tudo o que você pode usar em {empresa.nome}.</p>
      </header>
      <label className="flex h-11 items-center gap-2 rounded-[10px] border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-ring">
        <Search className="size-4 text-muted-foreground" aria-hidden />
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar serviço ou tela" className="h-full flex-1 bg-transparent text-[15px] outline-none" aria-label="Pesquisar serviço" />
      </label>
      {achados ? (
        <section className="rounded-2xl border border-border bg-card p-1.5">
          {achados.length ? <ul>{achados.map((i) => linha(i, "b-"))}</ul> : <p className="px-3 py-6 text-center text-sm text-muted-foreground">Nada encontrado para “{termo}”.</p>}
        </section>
      ) : (
        <>
          {favs.length ? (
            <section className="rounded-2xl border border-border bg-card p-1.5">
              <h2 className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">Favoritos</h2>
              <ul>{favs.map((i) => linha(i, "f-"))}</ul>
            </section>
          ) : null}
          <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
            {grupos.map((g) => (
              <section key={g.id} className="rounded-2xl border border-border bg-card p-1.5">
                <h2 className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">{g.rotulo}</h2>
                <ul>{g.itens.map((i) => linha({ ...i, grupo: g.rotulo }))}</ul>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
