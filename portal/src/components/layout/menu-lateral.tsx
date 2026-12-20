"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronsLeft, ChevronsRight, Search, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/marca/logo";
import { NOME_SISTEMA } from "@/lib/marca/sistema";
import { grupoAtivo, itemAtivo, type EmpresaMenu, type GrupoMenu, type ItemMenu } from "./navegacao";
import { MarcadorNavegacao } from "./navegacao-pendente";
import { LISTA_VAZIA, naFrente, usePreferencia } from "./preferencias";
import { SeletorContexto } from "./seletor-contexto";

export interface PropsMenuLateral {
  equipe: boolean;
  empresa: EmpresaMenu | null;
  /** A empresa está aberta pela equipe (o menu é o da empresa, com o botão de voltar ao escritório). */
  naEmpresa: boolean;
  empresas: EmpresaMenu[];
  grupos: GrupoMenu[];
  caminho: string;
  logoUrl: string | null;
  contadores: Record<string, number>;
  /** Só ícones (computador). */
  recolhido?: boolean;
  aoRecolher?: (v: boolean) => void;
}

/** Endereço guardado nos favoritos e recentes: na empresa, sem o identificador (vale para qualquer empresa). */
function chaveDoItem(href: string, empresa: EmpresaMenu | null) {
  const base = empresa ? `/e/${empresa.id}` : null;
  return base && href.startsWith(base) ? `@${href.slice(base.length)}` : href;
}
function hrefDaChave(chave: string, empresa: EmpresaMenu | null) {
  return chave.startsWith("@") ? (empresa ? `/e/${empresa.id}${chave.slice(1)}` : null) : chave;
}

function Contador({ n, className }: { n?: number; className?: string }) {
  if (!n) return null;
  return (
    <span className={cn("ml-auto min-w-5 rounded-full bg-muted px-1.5 text-center text-[11px] font-medium leading-5 tabular-nums text-muted-foreground", className)}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

function LinhaItem({
  item,
  ativo,
  contador,
  favorito,
  aoFavoritar,
  recuo = false,
}: {
  item: ItemMenu;
  ativo: boolean;
  contador?: number;
  favorito?: boolean;
  aoFavoritar?: () => void;
  recuo?: boolean;
}) {
  const Icone = item.icone;
  return (
    <div className="group/item relative">
      <Link
        href={item.href}
        aria-current={ativo ? "page" : undefined}
        className={cn(
          "relative flex h-8 items-center gap-2.5 rounded-lg pr-2 text-[13.5px] transition-colors duration-150 group-hover/item:pr-8 group-focus-within/item:pr-8",
          recuo ? "pl-3" : "pl-2.5",
          ativo
            ? "bg-sidebar-ativo font-medium text-sidebar-ativo-texto before:absolute before:inset-y-1.5 before:-left-3 before:w-[3px] before:rounded-r-full before:bg-primary"
            : "text-sidebar-foreground hover:bg-muted",
        )}
      >
        {recuo ? null : <Icone className={cn("size-4 shrink-0", ativo ? "text-primary" : "text-sidebar-muted")} strokeWidth={1.75} />}
        <span className="min-w-0 flex-1 truncate">{item.rotulo}</span>
        <Contador n={contador} className={cn(aoFavoritar && "group-hover/item:hidden group-focus-within/item:hidden")} />
        <MarcadorNavegacao />
      </Link>
      {aoFavoritar ? (
        <button
          type="button"
          onClick={aoFavoritar}
          aria-pressed={favorito}
          aria-label={favorito ? "Tirar dos favoritos" : "Fixar nos favoritos"}
          title={favorito ? `Tirar ${item.rotulo} dos favoritos` : `Fixar ${item.rotulo} nos favoritos`}
          className={cn(
            "absolute right-1 top-1 grid size-6 place-items-center rounded-md text-sidebar-muted opacity-0 transition-opacity hover:bg-card hover:text-foreground focus-visible:opacity-100 group-hover/item:opacity-100",
            favorito && "text-primary",
          )}
        >
          <Star className={cn("size-3.5", favorito && "fill-current")} />
        </button>
      ) : null}
    </div>
  );
}

export function MenuLateral({ equipe, empresa, naEmpresa, empresas, grupos, caminho, logoUrl, contadores, recolhido = false, aoRecolher }: PropsMenuLateral) {
  const ambiente = empresa && (naEmpresa || !equipe) ? "empresa" : "escritorio";
  const [favoritos, setFavoritos] = usePreferencia<string[]>(`favoritos:${ambiente}`, LISTA_VAZIA);
  const [recentes, setRecentes] = usePreferencia<string[]>(`recentes:${ambiente}`, LISTA_VAZIA);
  const [abertos, setAbertos] = usePreferencia<string[]>("grupos-abertos", LISTA_VAZIA);
  const [secoesFechadas, setSecoesFechadas] = usePreferencia<string[]>(`secoes-fechadas:${ambiente}`, LISTA_VAZIA);

  const todos = React.useMemo(() => grupos.flatMap((g) => g.itens), [grupos]);
  // O item mais específico é o atual (ex.: /financeiro/pagar não marca /financeiro)
  const atual = React.useMemo(() => todos.filter((i) => itemAtivo(caminho, i)).sort((a, b) => b.href.length - a.href.length)[0] ?? null, [todos, caminho]);
  const grupoDaPagina = grupoAtivo(caminho, grupos);

  // Páginas recentes: guarda a tela aberta (só as do menu)
  React.useEffect(() => {
    if (atual) setRecentes((l) => naFrente(l, chaveDoItem(atual.href, empresa), 6));
  }, [atual, empresa, setRecentes]);

  const porHref = React.useMemo(() => new Map(todos.map((i) => [i.href, i])), [todos]);
  const itensDe = (chaves: string[]) =>
    chaves
      .map((c) => hrefDaChave(c, empresa))
      .map((h) => (h ? porHref.get(h) : undefined))
      .filter((i): i is ItemMenu => Boolean(i));
  const listaFavoritos = itensDe(favoritos);
  const chavesFav = new Set(favoritos);
  const listaRecentes = itensDe(recentes)
    .filter((i) => i.href !== atual?.href && !chavesFav.has(chaveDoItem(i.href, empresa)))
    .slice(0, 4);

  const alternarFavorito = (item: ItemMenu) => {
    const c = chaveDoItem(item.href, empresa);
    setFavoritos((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c].slice(-8)));
  };
  const linha = (item: ItemMenu, recuo = false) => (
    <LinhaItem
      key={item.href}
      item={item}
      recuo={recuo}
      ativo={item.href === atual?.href}
      contador={contadores[item.href]}
      favorito={chavesFav.has(chaveDoItem(item.href, empresa))}
      aoFavoritar={() => alternarFavorito(item)}
    />
  );

  const abrirBusca = () => window.dispatchEvent(new Event("busca:abrir"));

  // ---------------------------------------------------------------- recolhido
  if (recolhido) {
    return (
      <>
        <div className="flex h-14 items-center justify-center border-b border-sidebar-borda">
          <Link href="/painel" aria-label="Início">
            <Logo versao="simbolo" className="h-7" />
          </Link>
        </div>
        <div className="flex flex-col items-center gap-1 border-b border-sidebar-borda py-3">
          <SeletorContexto empresas={empresas} atual={ambiente === "empresa" ? empresa : null} equipe={equipe} caminho={caminho} compacto />
          <button type="button" onClick={abrirBusca} className="grid size-9 place-items-center rounded-lg text-sidebar-muted hover:bg-muted hover:text-foreground" aria-label="Pesquisar (Ctrl+K)" title="Pesquisar (Ctrl+K)">
            <Search className="size-4" />
          </button>
        </div>
        <nav aria-label="Menu principal (ícones)" className="flex-1 space-y-1 overflow-y-auto py-3">
          {grupos.map((g, n) => {
            const Icone = g.icone;
            const ativo = g === grupoDaPagina;
            const pendentes = g.itens.reduce((s, i) => s + (contadores[i.href] ?? 0), 0);
            const novaSecao = n > 0 && g.secao !== grupos[n - 1].secao;
            return (
              <React.Fragment key={g.id}>
                {novaSecao ? <div className="mx-auto my-2 h-px w-6 bg-sidebar-borda" aria-hidden /> : null}
                <Link
                  href={g.itens[0].href}
                  title={g.rotulo}
                  aria-label={g.rotulo}
                  aria-current={ativo ? "page" : undefined}
                  className={cn(
                    "relative mx-auto grid size-9 place-items-center rounded-lg transition-colors",
                    ativo ? "bg-sidebar-ativo text-primary" : "text-sidebar-muted hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Icone className="size-[18px]" strokeWidth={1.75} />
                  {pendentes ? <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-atencao" aria-hidden /> : null}
                  <MarcadorNavegacao />
                </Link>
              </React.Fragment>
            );
          })}
        </nav>
        {aoRecolher ? (
          <div className="border-t border-sidebar-borda p-3">
            <button type="button" onClick={() => aoRecolher(false)} className="mx-auto grid size-9 place-items-center rounded-lg text-sidebar-muted hover:bg-muted hover:text-foreground" aria-label="Abrir o menu" title="Abrir o menu">
              <ChevronsRight className="size-4" />
            </button>
          </div>
        ) : null}
      </>
    );
  }

  // ---------------------------------------------------------------- aberto
  let secaoAnterior: string | undefined = "__inicio";
  const blocos: React.ReactNode[] = [];
  let atuais: React.ReactNode[] = [];
  let tituloAtual: string | undefined;
  let blocoComAtual = false;
  const fecharBloco = () => {
    if (!atuais.length) return;
    const titulo = tituloAtual;
    // A seção da página aberta nunca fica fechada
    const fechada = titulo ? secoesFechadas.includes(titulo) && !blocoComAtual : false;
    blocos.push(
      <Secao
        key={`s-${titulo ?? blocos.length}`}
        titulo={titulo}
        fechada={fechada}
        aoAlternar={titulo ? () => setSecoesFechadas((l) => (l.includes(titulo) ? l.filter((x) => x !== titulo) : [...l, titulo])) : undefined}
      >
        {atuais}
      </Secao>,
    );
    atuais = [];
    blocoComAtual = false;
  };
  for (const g of grupos) {
    if (g.secao !== secaoAnterior) {
      fecharBloco();
      tituloAtual = g.secao;
      secaoAnterior = g.secao;
    }
    if (g === grupoDaPagina) blocoComAtual = true;
    if (g.plano) {
      atuais.push(...g.itens.map((i) => linha(i)));
    } else if (g.itens.length === 1) {
      // Grupo de uma tela só: aparece com o nome e o ícone do grupo
      atuais.push(linha({ ...g.itens[0], rotulo: g.id === "inicio" ? g.itens[0].rotulo : g.rotulo, icone: g.icone }));
    } else {
      const temAtivo = g === grupoDaPagina;
      const aberto = abertos.includes(g.id) || temAtivo;
      const Icone = g.icone;
      const pendentes = g.itens.reduce((s, i) => s + (contadores[i.href] ?? 0), 0);
      const idLista = `menu-${ambiente}-${g.id}`;
      atuais.push(
        <div key={g.id}>
          <button
            type="button"
            aria-expanded={aberto}
            aria-controls={idLista}
            onClick={() => setAbertos((l) => (l.includes(g.id) ? l.filter((x) => x !== g.id) : [...l, g.id]))}
            className={cn(
              "flex h-8 w-full items-center gap-2.5 rounded-lg pl-2.5 pr-2 text-left text-[13.5px] transition-colors duration-150 hover:bg-muted",
              temAtivo ? "font-medium text-titulo" : "text-sidebar-foreground",
            )}
          >
            <Icone className={cn("size-4 shrink-0", temAtivo ? "text-primary" : "text-sidebar-muted")} strokeWidth={1.75} />
            <span className="min-w-0 flex-1 truncate">{g.rotulo}</span>
            {!aberto && pendentes ? <span className="size-1.5 rounded-full bg-atencao" aria-label={`${pendentes} pendentes`} /> : null}
            <ChevronDown className={cn("size-3.5 shrink-0 text-sidebar-muted transition-transform duration-200", aberto && "rotate-180")} />
          </button>
          {aberto ? (
            <div id={idLista} className="relative ml-[1.15rem] mt-0.5 space-y-0.5 border-l border-sidebar-borda pb-1 pl-2">
              {g.itens.map((i) => linha(i, true))}
            </div>
          ) : null}
        </div>,
      );
    }
  }
  fecharBloco();

  return (
    <>
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-sidebar-borda pl-4 pr-2">
        <Link href="/painel" className="flex min-w-0 items-center" aria-label="Início">
          {logoUrl ? <Logo logoUrl={logoUrl} className="h-8" /> : <Logo tamanho="sm" />}
        </Link>
        {aoRecolher ? (
          <button
            type="button"
            onClick={() => aoRecolher(true)}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-sidebar-muted hover:bg-muted hover:text-foreground"
            aria-label="Recolher o menu"
            title="Recolher o menu"
          >
            <ChevronsLeft className="size-4" />
          </button>
        ) : null}
      </div>
      <div className="shrink-0 space-y-2 px-3 pt-3">
        <SeletorContexto empresas={empresas} atual={ambiente === "empresa" ? empresa : null} equipe={equipe} caminho={caminho} />
        {equipe && ambiente === "empresa" ? (
          <Link
            href="/escritorio"
            className="flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-primary hover:bg-sidebar-ativo"
          >
            <ArrowLeft className="size-4" /> Voltar ao escritório
          </Link>
        ) : null}
        <button
          type="button"
          onClick={abrirBusca}
          className="flex h-9 w-full items-center gap-2 rounded-lg border border-sidebar-borda bg-background px-2.5 text-[13px] text-sidebar-muted transition-colors hover:border-input hover:text-foreground"
        >
          <Search className="size-4" />
          <span className="flex-1 text-left">Pesquisar</span>
          <kbd className="rounded border border-sidebar-borda bg-card px-1.5 font-sans text-[10px] font-medium">Ctrl K</kbd>
        </button>
      </div>
      <nav aria-label="Menu principal" className="flex-1 overflow-y-auto px-3 pb-4 pt-1">
        {listaFavoritos.length ? <Secao titulo="Favoritos">{listaFavoritos.map((i) => linha(i))}</Secao> : null}
        {listaRecentes.length ? (
          <Secao titulo="Recentes">
            {listaRecentes.map((i) => (
              <LinhaItem key={`r-${i.href}`} item={i} ativo={false} contador={contadores[i.href]} favorito={false} aoFavoritar={() => alternarFavorito(i)} />
            ))}
          </Secao>
        ) : null}
        {blocos}
      </nav>
      <div className="shrink-0 border-t border-sidebar-borda px-4 py-3 text-[11px] text-sidebar-muted">{NOME_SISTEMA}</div>
    </>
  );
}

function Secao({ titulo, fechada = false, aoAlternar, children }: { titulo?: string; fechada?: boolean; aoAlternar?: () => void; children: React.ReactNode }) {
  return (
    <div className="pt-3 first:pt-2">
      {titulo ? (
        aoAlternar ? (
          <button
            type="button"
            onClick={aoAlternar}
            aria-expanded={!fechada}
            className="group/secao flex h-7 w-full items-center gap-1 px-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.07em] text-sidebar-muted hover:text-foreground"
          >
            <span className="flex-1">{titulo}</span>
            <ChevronDown className={cn("size-3 opacity-0 transition group-hover/secao:opacity-100 group-focus-visible/secao:opacity-100", fechada && "-rotate-90 opacity-100")} />
          </button>
        ) : (
          <p className="flex h-7 items-center px-2.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-sidebar-muted">{titulo}</p>
        )
      ) : null}
      {fechada ? null : <div className="space-y-0.5">{children}</div>}
    </div>
  );
}
