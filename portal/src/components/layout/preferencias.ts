"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Preferências da navegação guardadas neste aparelho (menu recolhido,
 * favoritos, páginas e empresas recentes, seções fechadas). São conveniências
 * de quem usa o aparelho: não vão para o servidor e não mudam acesso nenhum.
 * Se o navegador não deixar guardar (janela anônima, por exemplo), o portal
 * funciona igual, só sem lembrar.
 */
const PREFIXO = "nav:";
const ouvintes = new Set<() => void>();
const cache = new Map<string, { bruto: string | null; valor: unknown }>();

function ler(chave: string): string | null {
  try {
    return window.localStorage.getItem(PREFIXO + chave);
  } catch {
    return null;
  }
}

function gravar(chave: string, valor: unknown) {
  try {
    window.localStorage.setItem(PREFIXO + chave, JSON.stringify(valor));
  } catch {
    /* sem armazenamento: segue sem lembrar */
  }
  ouvintes.forEach((o) => o());
}

function inscrever(o: () => void) {
  ouvintes.add(o);
  const aoMudarFora = (e: StorageEvent) => {
    if (e.key?.startsWith(PREFIXO)) o();
  };
  window.addEventListener("storage", aoMudarFora);
  return () => {
    ouvintes.delete(o);
    window.removeEventListener("storage", aoMudarFora);
  };
}

/** Valor guardado (o mesmo objeto enquanto não muda, para o React não redesenhar à toa). */
function obter<T>(chave: string, padrao: T): T {
  const bruto = ler(chave);
  const c = cache.get(chave);
  if (c && c.bruto === bruto) return c.valor as T;
  let valor: T = padrao;
  if (bruto) {
    try {
      valor = JSON.parse(bruto) as T;
    } catch {
      valor = padrao;
    }
  }
  cache.set(chave, { bruto, valor });
  return valor;
}

export function usePreferencia<T>(chave: string, padrao: T): [T, (v: T | ((anterior: T) => T)) => void] {
  const valor = useSyncExternalStore(
    inscrever,
    () => obter(chave, padrao),
    () => padrao,
  );
  const mudar = useCallback(
    (v: T | ((anterior: T) => T)) => {
      const atual = obter(chave, padrao);
      gravar(chave, typeof v === "function" ? (v as (a: T) => T)(atual) : v);
    },
    [chave, padrao],
  );
  return [valor, mudar];
}

/** Lista com o item mais novo na frente, sem repetidos e com tamanho máximo. */
export function naFrente(lista: string[], item: string, maximo: number) {
  return [item, ...lista.filter((x) => x !== item)].slice(0, maximo);
}

export const LISTA_VAZIA: string[] = [];
