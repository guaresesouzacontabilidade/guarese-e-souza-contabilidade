"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Copia o código de pagamento (linha digitável ou Pix) para colar no app do banco. */
export function BotaoCopiarCodigo({ codigo, rotulo }: { codigo: string; rotulo: string }) {
  const [copiado, setCopiado] = React.useState(false);
  const [falhou, setFalhou] = React.useState(false);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(rotulo.includes("Pix") ? codigo : codigo.replace(/\D/g, ""));
      setCopiado(true);
      setFalhou(false);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      setFalhou(true);
    }
  }
  return (
    <span className="inline-flex flex-col items-start">
      <Button tamanho="sm" variante="contorno" onClick={copiar} aria-label={copiado ? "Copiado" : rotulo} title={codigo}>
        {copiado ? <Check /> : <Copy />} {copiado ? "Copiado" : rotulo}
      </Button>
      {falhou ? (
        <span className="mt-1 max-w-[16rem] break-all text-[11px] text-muted-foreground" data-testid="codigo-manual">
          Não deu para copiar sozinho. Selecione e copie: {codigo}
        </span>
      ) : null}
    </span>
  );
}
