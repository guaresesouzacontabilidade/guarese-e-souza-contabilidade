"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

const CHAVE = "ocultar-valores";

/**
 * Botão de esconder os valores em dinheiro da tela (para usar o portal na
 * frente de outras pessoas). Marca o documento com data-ocultar-valores e
 * guarda a escolha só neste aparelho. Os valores escondidos levam a classe
 * "valor-sensivel".
 */
export function AlternarValores({ className }: { className?: string }) {
  const [oculto, setOculto] = useState(false);
  useEffect(() => {
    let salvo = false;
    try {
      salvo = localStorage.getItem(CHAVE) === "1";
    } catch {
      /* navegador sem armazenamento: começa mostrando */
    }
    document.documentElement.toggleAttribute("data-ocultar-valores", salvo);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOculto(salvo);
  }, []);
  function alternar() {
    const novo = !oculto;
    setOculto(novo);
    document.documentElement.toggleAttribute("data-ocultar-valores", novo);
    try {
      localStorage.setItem(CHAVE, novo ? "1" : "0");
    } catch {
      /* sem armazenamento: vale só nesta tela */
    }
  }
  return (
    <button
      type="button"
      onClick={alternar}
      aria-pressed={oculto}
      className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors", className)}
    >
      {oculto ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
      {oculto ? "Mostrar valores" : "Ocultar valores"}
    </button>
  );
}
