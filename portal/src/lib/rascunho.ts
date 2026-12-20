"use client";

import * as React from "react";

/**
 * Rascunhos guardados neste aparelho: o que a pessoa está escrevendo (uma
 * mensagem, uma dúvida) não se perde se a internet cair, o celular trocar de
 * aplicativo ou a sessão pedir para entrar de novo. Ficam até 7 dias e são
 * apagados ao enviar, ao sair do portal e quando outra pessoa entra neste
 * aparelho.
 */
const PREFIXO = "rascunho:";
const DONO = "rascunho-dono";
const VALIDADE_MS = 7 * 86_400_000;

function ler(chave: string): string {
  try {
    const bruto = localStorage.getItem(PREFIXO + chave);
    if (!bruto) return "";
    const r = JSON.parse(bruto) as { t?: unknown; em?: unknown };
    if (typeof r.t !== "string" || typeof r.em !== "number" || Date.now() - r.em > VALIDADE_MS) {
      localStorage.removeItem(PREFIXO + chave);
      return "";
    }
    return r.t;
  } catch {
    return "";
  }
}

function gravar(chave: string, texto: string) {
  try {
    if (texto.trim()) localStorage.setItem(PREFIXO + chave, JSON.stringify({ t: texto.slice(0, 10000), em: Date.now() }));
    else localStorage.removeItem(PREFIXO + chave);
  } catch {
    /* sem armazenamento (janela anônima): o rascunho vale só enquanto a tela estiver aberta */
  }
}

/** Apaga todos os rascunhos deste aparelho (ao sair do portal). */
export function limparRascunhos() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIXO)) localStorage.removeItem(k);
  } catch {
    /* sem armazenamento */
  }
}

/** Outra pessoa entrou neste aparelho: os rascunhos da anterior somem. */
export function conferirDonoRascunhos(usuarioId: string) {
  try {
    if (localStorage.getItem(DONO) !== usuarioId) {
      limparRascunhos();
      localStorage.setItem(DONO, usuarioId);
    }
  } catch {
    /* sem armazenamento */
  }
}

/** Texto com rascunho: [valor, mudar, limpar, recuperado (havia rascunho ao abrir)]. */
export function useRascunho(chave: string | null, inicial = ""): [string, (v: string) => void, () => void, boolean] {
  const [valor, setValor] = React.useState(inicial);
  const [recuperado, setRecuperado] = React.useState(false);
  const espera = React.useRef<number | undefined>(undefined);

  React.useEffect(() => {
    if (!chave) return;
    const salvo = ler(chave);
    if (salvo) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setValor(salvo);
      setRecuperado(true);
    }
  }, [chave]);

  const mudar = React.useCallback(
    (v: string) => {
      setValor(v);
      if (!chave) return;
      window.clearTimeout(espera.current);
      espera.current = window.setTimeout(() => gravar(chave, v), 300);
    },
    [chave],
  );
  const limpar = React.useCallback(() => {
    window.clearTimeout(espera.current);
    setValor("");
    setRecuperado(false);
    if (chave) gravar(chave, "");
  }, [chave]);

  return [valor, mudar, limpar, recuperado];
}

/** Chave de um envio: a mesma enquanto o envio não for confirmado (o servidor não duplica). */
export function useChaveEnvio(): [() => string, () => void] {
  const ref = React.useRef<string | null>(null);
  const atual = React.useCallback(() => (ref.current ??= crypto.randomUUID()), []);
  const renovar = React.useCallback(() => {
    ref.current = null;
  }, []);
  return [atual, renovar];
}
