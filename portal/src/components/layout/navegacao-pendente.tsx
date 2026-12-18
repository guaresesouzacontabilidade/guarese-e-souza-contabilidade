"use client";

import * as React from "react";
import { useLinkStatus } from "next/link";
import { cn } from "@/lib/utils";
import { CarregandoPagina } from "./carregando-pagina";

/**
 * Resposta imediata ao clicar no menu: enquanto a página nova vem do
 * servidor, a área da página mostra o esqueleto ("pagina": menu lateral,
 * abas do topo, barra inferior do celular) ou fica esmaecida ("secao":
 * submenus dentro da página, que continuam visíveis). Tudo no navegador —
 * a resposta do servidor (inclusive "página não encontrada") não muda.
 */
type Tipo = "pagina" | "secao";

const Registro = React.createContext<((tipo: Tipo) => () => void) | null>(null);
const Estado = React.createContext<Tipo | null>(null);

export function ProvedorNavegacao({ children }: { children: React.ReactNode }) {
  const [abertas, setAbertas] = React.useState({ pagina: 0, secao: 0 });
  const iniciar = React.useCallback((tipo: Tipo) => {
    setAbertas((a) => ({ ...a, [tipo]: a[tipo] + 1 }));
    return () => setAbertas((a) => ({ ...a, [tipo]: Math.max(0, a[tipo] - 1) }));
  }, []);
  const estado: Tipo | null = abertas.pagina > 0 ? "pagina" : abertas.secao > 0 ? "secao" : null;
  return (
    <Registro.Provider value={iniciar}>
      <Estado.Provider value={estado}>{children}</Estado.Provider>
    </Registro.Provider>
  );
}

/** Vai dentro de um <Link> do menu: avisa enquanto a página do link está sendo aberta. */
export function MarcadorNavegacao({ tipo = "pagina" }: { tipo?: Tipo }) {
  const { pending } = useLinkStatus();
  const iniciar = React.useContext(Registro);
  React.useEffect(() => {
    if (!pending || !iniciar) return;
    return iniciar(tipo);
  }, [pending, iniciar, tipo]);
  return null;
}

/** Área da página: esqueleto na troca de página; conteúdo esmaecido na troca de seção. */
export function ConteudoNavegacao({ children }: { children: React.ReactNode }) {
  const estado = React.useContext(Estado);
  return (
    <>
      {estado === "pagina" ? <CarregandoPagina /> : null}
      <div
        hidden={estado === "pagina"}
        aria-busy={estado === "secao" ? true : undefined}
        className={cn("transition-opacity", estado === "secao" && "pointer-events-none opacity-50")}
      >
        {children}
      </div>
    </>
  );
}
