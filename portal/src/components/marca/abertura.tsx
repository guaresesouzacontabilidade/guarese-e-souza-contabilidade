"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { COOKIE_ABERTURA } from "@/lib/marca/abertura";
import { SimboloTracado } from "./simbolo-tracado";

/**
 * Abertura depois da entrada: uma linha clara percorre o contorno do símbolo,
 * o símbolo aparece e, embaixo, o nome CATARINENSE TECH. Vem pronta do
 * servidor (começa enquanto o portal carrega) e sai assim que a página está
 * pronta no aparelho — sem tempo de espera inventado. Quem desliga as
 * animações no aparelho vê o símbolo parado pelo mesmo tempo do carregamento.
 */
export function AberturaMarca() {
  const [saindo, setSaindo] = React.useState(false);
  const [fim, setFim] = React.useState(false);

  React.useEffect(() => {
    document.cookie = `${COOKIE_ABERTURA}=; path=/; max-age=0; samesite=lax`;
    let t: number | undefined;
    const pronto = () => {
      setSaindo(true);
      t = window.setTimeout(() => setFim(true), 320);
    };
    const quandoCarregar = () => void (document.fonts?.ready ?? Promise.resolve()).then(pronto);
    if (document.readyState === "complete") quandoCarregar();
    else window.addEventListener("load", quandoCarregar, { once: true });
    return () => {
      window.removeEventListener("load", quandoCarregar);
      window.clearTimeout(t);
    };
  }, []);

  if (fim) return null;
  return (
    <div
      aria-hidden
      data-testid="abertura-marca"
      className={cn(
        "abertura-marca fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-institucional text-institucional-texto transition-opacity duration-300",
        saindo && "pointer-events-none opacity-0",
      )}
    >
      <div className="relative size-28 sm:size-32">
        <SimboloTracado className="absolute inset-0 size-full text-[#7fd6b0] [filter:drop-shadow(0_0_6px_rgb(127_214_176/0.65))]" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/simbolo.png" alt="" className="abertura-simbolo absolute inset-0 size-full object-contain" />
      </div>
      <p className="abertura-nome text-center leading-none">
        <span className="block font-marca text-2xl font-bold tracking-[0.04em]">CATARINENSE</span>
        <span className="mt-2 block text-[11px] font-semibold tracking-[0.6em] text-institucional-texto/75">TECH</span>
      </p>
    </div>
  );
}
