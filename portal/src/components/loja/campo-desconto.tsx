"use client";

import { Input } from "@/components/ui/form";
import type { Decimal } from "@/lib/dinheiro";
import { lerDigitado, resumoDesconto, trocarModo, type Desconto } from "@/lib/gestao/desconto";
import { cn } from "@/lib/utils";

/**
 * Campo de desconto em reais ou em porcentagem: o botão R$ / % troca o modo
 * (convertendo o que já foi digitado) e, embaixo, aparece o equivalente
 * ("= R$ 12,50" ou "= 10%"). Digitar "10%" já passa para porcentagem.
 */
export function CampoDesconto({
  id,
  valor,
  base,
  aoMudar,
  compacto = false,
  rotulo = "Desconto",
}: {
  id: string;
  valor: Desconto;
  /** Valor sobre o qual a porcentagem é calculada. */
  base: Decimal;
  aoMudar: (d: Desconto) => void;
  compacto?: boolean;
  rotulo?: string;
}) {
  const resumo = resumoDesconto(base, valor);
  return (
    <div className={cn("flex flex-col", compacto ? "items-end" : "items-stretch")}>
      <div className="flex items-stretch gap-1">
        <Input
          id={id}
          inputMode="decimal"
          className={cn(compacto ? "h-8 w-24 text-right" : "min-w-0 flex-1", resumo?.erro && "border-perigo")}
          value={valor.texto}
          placeholder={valor.modo === "pct" ? "0%" : "0,00"}
          onChange={(e) => aoMudar(lerDigitado(valor, e.target.value))}
          aria-describedby={resumo ? `${id}-resumo` : undefined}
        />
        <div className={cn("inline-flex shrink-0 overflow-hidden rounded-lg border border-input text-xs font-semibold", compacto ? "h-8" : "h-10")} role="group" aria-label={`${rotulo} em reais ou em porcentagem`}>
          {(["reais", "pct"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={valor.modo === m}
              title={m === "reais" ? "Desconto em reais" : "Desconto em porcentagem"}
              onClick={() => aoMudar(trocarModo(base, valor, m))}
              className={cn("px-2", valor.modo === m ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted")}
            >
              {m === "reais" ? "R$" : "%"}
            </button>
          ))}
        </div>
      </div>
      {resumo ? (
        <span id={`${id}-resumo`} className={cn("mt-0.5 text-xs numero", resumo.erro ? "text-perigo" : "text-muted-foreground")}>
          {resumo.texto}
        </span>
      ) : null}
    </div>
  );
}
