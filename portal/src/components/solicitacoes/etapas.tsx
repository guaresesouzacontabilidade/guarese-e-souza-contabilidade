"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Campo, Input, Select } from "@/components/ui/form";
import { definirEtapaSolicitacao } from "@/lib/solicitacoes/acoes";

/**
 * Linha do tempo do serviço: as etapas reais (do catálogo do escritório), com
 * as já feitas marcadas, a atual em destaque e as próximas apagadas. Quando a
 * solicitação termina, todas ficam marcadas; cancelada, a linha para onde
 * estava.
 */
export function LinhaEtapas({ etapas, atual, status }: { etapas: string[]; atual: number; status: string }) {
  const concluida = status === "concluida";
  return (
    <ol className="space-y-0" aria-label="Etapas do serviço">
      {etapas.map((nome, i) => {
        const feita = concluida || i < atual;
        const agora = !concluida && i === atual && status !== "cancelada";
        return (
          <li key={nome} className="relative flex gap-3 pb-4 last:pb-0" aria-current={agora ? "step" : undefined}>
            {i < etapas.length - 1 ? <span aria-hidden className={cn("absolute left-[0.6875rem] top-6 h-[calc(100%-1rem)] w-px", feita ? "bg-primary" : "bg-border")} /> : null}
            <span
              aria-hidden
              className={cn(
                "relative z-10 grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold",
                feita ? "border-primary bg-primary text-primary-foreground" : agora ? "border-primary bg-card text-primary ring-4 ring-secondary" : "border-border bg-card text-muted-foreground",
              )}
            >
              {feita ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={cn("pt-0.5 text-sm", feita ? "text-foreground" : agora ? "font-semibold text-titulo" : "text-muted-foreground")}>
              {nome}
              {agora ? <span className="ml-2 text-xs font-normal text-primary">etapa atual</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A equipe escolhe a etapa (com um comentário opcional para o cliente). */
export function FormEtapaEquipe({ empresaId, solicitacaoId, etapas, atual }: { empresaId: string; solicitacaoId: string; etapas: string[]; atual: number }) {
  const acao = definirEtapaSolicitacao.bind(null, empresaId, solicitacaoId);
  return (
    <FormularioAcao acao={acao} className="space-y-3">
      {({ estado, pendente }) => (
        <>
          {estado.mensagem && !estado.ok ? <p className="text-sm text-perigo">{estado.mensagem}</p> : null}
          <Campo rotulo="Etapa do serviço" htmlFor="sol-etapa">
            <Select id="sol-etapa" name="etapa" defaultValue={String(Math.min(atual + 1, etapas.length - 1))}>
              {etapas.map((e, i) => (
                <option key={e} value={i}>
                  {i + 1}. {e}
                  {i === atual ? " (atual)" : ""}
                </option>
              ))}
            </Select>
          </Campo>
          <Campo rotulo="Comentário para o cliente (opcional)" htmlFor="sol-etapa-com">
            <Input id="sol-etapa-com" name="comentario" maxLength={500} placeholder="Ex.: protocolado na Junta Comercial" />
          </Campo>
          <BotaoEnviar pendente={pendente}>Atualizar etapa</BotaoEnviar>
        </>
      )}
    </FormularioAcao>
  );
}
