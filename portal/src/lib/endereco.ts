"use client";

import { useSyncExternalStore } from "react";

const nada = () => () => {};

/**
 * Confere um parâmetro do endereço só no navegador (no servidor responde
 * "não"). Usado para abrir direto um formulário quando a pessoa chega pelo
 * "+ Novo" (ex.: /loja/produtos?novo=1).
 */
export function useParametroNoEndereco(nome: string, valor = "1") {
  return useSyncExternalStore(
    nada,
    () => new URLSearchParams(window.location.search).get(nome) === valor,
    () => false,
  );
}
