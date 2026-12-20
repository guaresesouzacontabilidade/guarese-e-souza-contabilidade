"use client";

import { KeyRound, PlugZap, Power, PowerOff, Trash2 } from "lucide-react";
import { BotaoAcao, BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Campo, Input } from "@/components/ui/form";
import { ligarIntegra, removerChavesIntegra, salvarChavesIntegra, testarIntegra } from "@/lib/integra-contador/acoes";

export interface ConfigIntegraTela {
  ativo: boolean;
  chave_final: string | null;
}

/** Chaves do Integra Contador (Serpro), teste e liga/desliga — só o administrador. */
export function ConfigurarIntegraContador({ cfg }: { cfg: ConfigIntegraTela }) {
  return (
    <div className="space-y-4">
      <FormularioAcao acao={salvarChavesIntegra} resetarAoSucesso className="space-y-2">
        {({ estado, pendente }) => (
          <>
            <Campo rotulo={cfg.chave_final ? `Consumer Key cadastrada (termina em …${cfg.chave_final}). Para trocar, cole as novas:` : "Consumer Key"} htmlFor="integra-key" erro={estado.erros?.consumer_key}>
              <Input id="integra-key" name="consumer_key" autoComplete="off" spellCheck={false} />
            </Campo>
            <Campo rotulo="Consumer Secret" htmlFor="integra-secret" erro={estado.erros?.consumer_secret}>
              <Input id="integra-secret" name="consumer_secret" type="password" autoComplete="off" spellCheck={false} />
            </Campo>
            {estado.mensagem && !estado.ok ? <p className="text-xs text-perigo">{estado.mensagem}</p> : null}
            <BotaoEnviar pendente={pendente} tamanho="sm" textoPendente="Guardando e testando...">
              <KeyRound /> Guardar e testar
            </BotaoEnviar>
          </>
        )}
      </FormularioAcao>
      {cfg.chave_final ? (
        <div className="flex flex-wrap gap-2">
          <BotaoAcao acao={testarIntegra} tamanho="sm" variante="contorno">
            <PlugZap /> Testar conexão
          </BotaoAcao>
          {cfg.ativo ? (
            <BotaoAcao acao={() => ligarIntegra(false)} tamanho="sm" variante="contorno">
              <PowerOff /> Desligar
            </BotaoAcao>
          ) : (
            <BotaoAcao acao={() => ligarIntegra(true)} tamanho="sm">
              <Power /> Ligar
            </BotaoAcao>
          )}
          <BotaoAcao acao={removerChavesIntegra} tamanho="sm" variante="fantasma" confirmar={{ titulo: "Remover as chaves do Integra Contador?", descricao: "A emissão automática do DAS fica desconectada.", textoConfirmar: "Remover", perigo: true }}>
            <Trash2 /> Remover chaves
          </BotaoAcao>
        </div>
      ) : null}
    </div>
  );
}
