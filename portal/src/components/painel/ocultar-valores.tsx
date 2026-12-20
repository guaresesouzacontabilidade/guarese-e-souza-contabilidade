"use client";

import { useEffect } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePreferencia } from "@/components/layout/preferencias";

/**
 * Botão de esconder os valores em dinheiro da tela toda (para usar o portal na
 * frente de outras pessoas). Todos os botões da tela andam juntos; a escolha
 * fica só neste aparelho. O documento recebe data-ocultar-valores e os
 * valores escondidos levam a classe "valor-sensivel".
 */
export function AlternarValores({ className, compacto = false }: { className?: string; compacto?: boolean }) {
  const [oculto, setOculto] = usePreferencia<boolean>("ocultar-valores", false);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-ocultar-valores", oculto);
  }, [oculto]);
  return (
    <button
      type="button"
      onClick={() => setOculto(!oculto)}
      aria-pressed={oculto}
      aria-label={compacto ? (oculto ? "Mostrar valores" : "Ocultar valores") : undefined}
      title={compacto ? (oculto ? "Mostrar valores" : "Ocultar valores") : undefined}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg text-xs font-medium transition-colors",
        compacto ? "size-9 justify-center text-muted-foreground hover:bg-muted hover:text-foreground" : "h-8 px-2.5",
        className,
      )}
    >
      {oculto ? <Eye className={compacto ? "size-[18px]" : "size-4"} aria-hidden /> : <EyeOff className={compacto ? "size-[18px]" : "size-4"} aria-hidden />}
      {compacto ? null : oculto ? "Mostrar valores" : "Ocultar valores"}
    </button>
  );
}
