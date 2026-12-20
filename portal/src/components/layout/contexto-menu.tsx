"use client";

import * as React from "react";
import type { EmpresaMenu, GrupoMenu } from "./navegacao";

/** O menu do ambiente atual (já filtrado pelas permissões), para telas como "Todos os serviços". */
export interface ValorContextoMenu {
  grupos: GrupoMenu[];
  empresa: EmpresaMenu | null;
  contadores: Record<string, number>;
}

const Contexto = React.createContext<ValorContextoMenu>({ grupos: [], empresa: null, contadores: {} });

export function ProvedorMenu({ valor, children }: { valor: ValorContextoMenu; children: React.ReactNode }) {
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useMenuAtual() {
  return React.useContext(Contexto);
}
