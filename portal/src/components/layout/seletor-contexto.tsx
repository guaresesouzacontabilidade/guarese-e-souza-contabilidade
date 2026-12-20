"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronsUpDown, Search, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { MarcaEmpresa } from "@/components/empresas/marca-empresa";
import { Popover, PopoverConteudo, PopoverGatilho } from "@/components/ui/menu";
import { formatarDocumento } from "@/lib/formatos";
import { filtrarLista } from "@/lib/busca";
import { ROTULO_PAPEL } from "@/lib/permissoes";
import type { EmpresaMenu } from "./navegacao";
import { LISTA_VAZIA, usePreferencia } from "./preferencias";

/**
 * Troca de ambiente: o escritório ou uma empresa. A equipe vê "Meu
 * escritório", as empresas favoritas, as recentes e a pesquisa; o cliente
 * vê as próprias empresas. Ao trocar de empresa, a tela continua na mesma
 * seção (ex.: o financeiro de uma vai para o financeiro da outra).
 */
export function SeletorContexto({
  empresas,
  atual,
  equipe,
  caminho,
  compacto = false,
  soLogoNoCelular = false,
  className,
}: {
  empresas: EmpresaMenu[];
  /** Empresa do ambiente atual; null = escritório. */
  atual: EmpresaMenu | null;
  equipe: boolean;
  caminho: string;
  /** Só a marca (menu recolhido). */
  compacto?: boolean;
  /** No topo do celular: com a logo da empresa, mostra só a logo (o nome está nela e na página). */
  soLogoNoCelular?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [aberto, setAberto] = React.useState(false);
  const [busca, setBusca] = React.useState("");
  const [favoritas, setFavoritas] = usePreferencia<string[]>("empresas-favoritas", LISTA_VAZIA);
  const [recentes] = usePreferencia<string[]>("empresas-recentes", LISTA_VAZIA);

  const titulo = atual ? atual.nome : equipe ? "Meu escritório" : "Selecionar empresa";
  const detalhe = atual ? formatarDocumento(atual.documento) : equipe ? `Carteira · ${empresas.length} ${empresas.length === 1 ? "empresa" : "empresas"}` : "";
  const marca = atual ? (
    <MarcaEmpresa nome={atual.nome} logo={atual.logo ?? null} className={compacto ? "h-9 min-w-9" : "h-8 min-w-8"} />
  ) : (
    <span className={cn("grid shrink-0 place-items-center rounded-lg bg-institucional text-institucional-texto", compacto ? "size-9" : "size-8")}>
      <Building2 className="size-4" />
    </span>
  );

  // Cliente com uma empresa só: mostra a empresa, sem lista para escolher
  if (!equipe && empresas.length <= 1) {
    if (!atual) return null;
    return compacto ? (
      <span title={atual.nome}>{marca}</span>
    ) : (
      <div className={cn("flex min-w-0 items-center gap-2.5 rounded-xl border border-sidebar-borda px-2 py-1.5", className)}>
        {marca}
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold text-titulo">{atual.nome}</span>
          <span className="block truncate text-[11px] text-muted-foreground">{detalhe}</span>
        </span>
      </div>
    );
  }

  function trocar(id: string) {
    setAberto(false);
    setBusca("");
    // Mantém a mesma seção ao trocar de empresa (ex.: /e/A/financeiro → /e/B/financeiro)
    const secao = /^\/e\/[0-9a-f-]{36}(\/[a-z-]+)?/i.exec(caminho)?.[1] ?? "";
    router.push(`/e/${id}${secao}`);
  }
  const alternarFavorita = (id: string) => setFavoritas((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  const porId = new Map(empresas.map((e) => [e.id, e]));
  const termo = busca.trim();
  const listaFavoritas = favoritas.map((id) => porId.get(id)).filter((e): e is EmpresaMenu => Boolean(e));
  const listaRecentes = recentes
    .map((id) => porId.get(id))
    .filter((e): e is EmpresaMenu => Boolean(e) && !favoritas.includes(e!.id))
    .slice(0, 5);
  const resultado = termo ? filtrarLista(empresas, termo, (e) => [e.nome, e.documento]).slice(0, 40) : null;
  // Sem busca: clientes veem todas; a equipe vê favoritas e recentes (a carteira inteira pela pesquisa)
  const todas = !termo && (!equipe || (!listaFavoritas.length && !listaRecentes.length)) ? empresas.slice(0, 40) : null;

  const linha = (e: EmpresaMenu) => (
    <li key={e.id} className="group/emp relative">
      <button
        role="option"
        aria-selected={atual?.id === e.id}
        onClick={() => trocar(e.id)}
        className="flex w-full items-center gap-2.5 rounded-lg py-1.5 pl-2 pr-9 text-left text-sm hover:bg-muted"
      >
        <MarcaEmpresa nome={e.nome} logo={e.logo ?? null} className="h-7 min-w-7" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{e.nome}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {formatarDocumento(e.documento)}
            {!equipe ? ` · ${ROTULO_PAPEL[e.papel] ?? e.papel}` : ""}
            {e.demonstracao ? " · demonstração" : ""}
          </span>
        </span>
        {atual?.id === e.id ? <Check className="size-4 shrink-0 text-primary" /> : null}
      </button>
      {equipe ? (
        <button
          type="button"
          onClick={() => alternarFavorita(e.id)}
          aria-pressed={favoritas.includes(e.id)}
          aria-label={favoritas.includes(e.id) ? `Tirar ${e.nome} das favoritas` : `Marcar ${e.nome} como favorita`}
          className={cn(
            "absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground opacity-0 hover:bg-card hover:text-foreground focus-visible:opacity-100 group-hover/emp:opacity-100",
            favoritas.includes(e.id) && "text-primary opacity-100",
          )}
        >
          <Star className={cn("size-3.5", favoritas.includes(e.id) && "fill-current")} />
        </button>
      ) : null}
    </li>
  );
  const titulo2 = (t: string) => (
    <li role="presentation" className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.07em] text-muted-foreground first:pt-1">
      {t}
    </li>
  );

  return (
    <Popover
      open={aberto}
      onOpenChange={(v) => {
        setAberto(v);
        if (!v) setBusca("");
      }}
    >
      <PopoverGatilho asChild>
        {compacto ? (
          <button className={cn("rounded-lg", className)} aria-label={`Ambiente: ${titulo}. Trocar`} title={titulo}>
            {marca}
          </button>
        ) : (
          <button
            className={cn(
              "flex w-full min-w-0 items-center gap-2.5 rounded-xl border border-sidebar-borda bg-card px-2 py-1.5 text-left transition-colors hover:border-input",
              className,
            )}
            aria-label={`Ambiente: ${titulo}. Trocar de empresa`}
          >
            {marca}
            <span className={cn("min-w-0 flex-1", soLogoNoCelular && atual?.logo && "hidden sm:block")}>
              <span className="block truncate text-[13px] font-semibold text-titulo">{titulo}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{detalhe}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
          </button>
        )}
      </PopoverGatilho>
      <PopoverConteudo align="start" className="w-[min(24rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Pesquisar empresa (nome ou CNPJ)"
            className="h-11 w-full bg-transparent text-sm outline-none"
            aria-label="Pesquisar empresa"
          />
        </div>
        <ul className="max-h-[min(26rem,60dvh)] overflow-y-auto p-1.5" role="listbox" aria-label="Empresas">
          {equipe && !termo ? (
            <li>
              <Link
                href="/escritorio"
                onClick={() => setAberto(false)}
                className={cn("flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-muted", !atual && "bg-sidebar-ativo")}
              >
                <span className="grid size-7 place-items-center rounded-lg bg-institucional text-institucional-texto">
                  <Building2 className="size-3.5" />
                </span>
                <span className="flex-1 font-medium">Meu escritório</span>
                {!atual ? <Check className="size-4 text-primary" /> : null}
              </Link>
            </li>
          ) : null}
          {resultado ? (
            <>
              {titulo2(`${resultado.length} encontrada${resultado.length === 1 ? "" : "s"}`)}
              {resultado.map(linha)}
              {resultado.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nenhuma empresa com esse nome ou CNPJ.</li> : null}
            </>
          ) : (
            <>
              {equipe && listaFavoritas.length ? (
                <>
                  {titulo2("Favoritas")}
                  {listaFavoritas.map(linha)}
                </>
              ) : null}
              {equipe && listaRecentes.length ? (
                <>
                  {titulo2("Recentes")}
                  {listaRecentes.map(linha)}
                </>
              ) : null}
              {todas ? (
                <>
                  {titulo2(equipe ? "Empresas da carteira" : "Suas empresas")}
                  {todas.map(linha)}
                </>
              ) : null}
              {equipe && !todas ? <li className="px-2 pb-1 pt-3 text-xs text-muted-foreground">Digite para pesquisar entre as {empresas.length} empresas da carteira.</li> : null}
            </>
          )}
        </ul>
      </PopoverConteudo>
    </Popover>
  );
}
