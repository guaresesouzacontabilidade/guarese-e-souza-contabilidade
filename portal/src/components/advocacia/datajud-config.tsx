"use client";

import { KeyRound, PlugZap, PowerOff, Trash2 } from "lucide-react";
import { BotaoAcao, BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Campo, Checkbox, Input } from "@/components/ui/form";
import { salvarConferenciaDataJud } from "@/lib/advocacia/acoes";
import { desligarDataJud, removerChaveDataJud, salvarChaveDataJud, testarDataJud } from "@/lib/advocacia/acoes-datajud-config";

/** Página do CNJ onde a chave pública do DataJud é publicada. */
export const PAGINA_CHAVE_DATAJUD = "https://datajud-wiki.cnj.jus.br/api-publica/acesso/";

/** Conferência diária dos processos no tribunal (configurações do escritório de advocacia). */
export function FormConferenciaDataJud({ empresaId, automatico, conectado }: { empresaId: string; automatico: boolean; conectado: boolean }) {
  return (
    <FormularioAcao acao={salvarConferenciaDataJud.bind(null, empresaId)} className="space-y-3">
      {({ pendente }) => (
        <>
          <label className="flex items-start gap-2 text-sm text-foreground">
            <Checkbox name="datajud_automatico" defaultChecked={automatico} className="mt-0.5" />
            <span>
              Conferir os processos ativos no tribunal todo dia
              <span className="block text-xs text-muted-foreground">
                De madrugada, o portal busca no DataJud as movimentações novas dos processos ativos com número e avisa no sino o responsável e a equipe de cada processo.
              </span>
            </span>
          </label>
          {!conectado ? (
            <p className="text-xs text-muted-foreground">A consulta ainda está desconectada: só passa a funcionar quando o escritório de contabilidade ativar a chave do DataJud.</p>
          ) : null}
          <BotaoEnviar pendente={pendente} tamanho="sm">
            Salvar
          </BotaoEnviar>
        </>
      )}
    </FormularioAcao>
  );
}

export interface ConfigDataJudTela {
  ativa: boolean;
  chave_final: string | null;
  teste_ok: boolean | null;
  teste_erro: string | null;
  testada_em: string | null;
}

/** Chave do DataJud (administrador do escritório de contabilidade). */
export function ConfigurarDataJud({ cfg }: { cfg: ConfigDataJudTela }) {
  return (
    <div className="space-y-4">
      <FormularioAcao acao={salvarChaveDataJud} resetarAoSucesso className="space-y-2">
        {({ estado, pendente }) => (
          <>
            <Campo
              rotulo={cfg.chave_final ? `Chave cadastrada (termina em …${cfg.chave_final}). Para trocar, cole a nova:` : "Chave pública do DataJud"}
              htmlFor="chave-datajud"
              erro={estado.erros?.chave}
              ajuda={
                <>
                  O CNJ publica a chave pública na{" "}
                  <a href={PAGINA_CHAVE_DATAJUD} target="_blank" rel="noreferrer" className="text-primary underline">
                    página de acesso do DataJud
                  </a>{" "}
                  e pode trocá-la a qualquer momento. Ela é testada, guardada cifrada e não aparece mais na tela.
                </>
              }
            >
              <Input id="chave-datajud" name="chave" type="password" autoComplete="off" spellCheck={false} placeholder="Cole a chave (com ou sem “APIKey”)" />
            </Campo>
            <BotaoEnviar pendente={pendente} variante="contorno" tamanho="sm" textoPendente="Testando e guardando...">
              <KeyRound /> Guardar chave
            </BotaoEnviar>
          </>
        )}
      </FormularioAcao>
      {cfg.chave_final ? (
        <div className="flex flex-wrap gap-2">
          <BotaoAcao variante="contorno" tamanho="sm" acao={testarDataJud}>
            <PlugZap /> {cfg.ativa ? "Testar conexão" : "Testar e ligar"}
          </BotaoAcao>
          {cfg.ativa ? (
            <BotaoAcao
              variante="fantasma"
              tamanho="sm"
              acao={desligarDataJud}
              confirmar={{ titulo: "Desligar a consulta ao tribunal?", descricao: "Os escritórios de advocacia deixam de buscar movimentações no DataJud até você religar.", textoConfirmar: "Desligar" }}
            >
              <PowerOff /> Desligar
            </BotaoAcao>
          ) : null}
          <BotaoAcao
            variante="fantasma"
            tamanho="sm"
            acao={removerChaveDataJud}
            confirmar={{ titulo: "Remover a chave do DataJud?", descricao: "A consulta ao tribunal fica desconectada em todos os escritórios de advocacia.", textoConfirmar: "Remover", perigo: true }}
          >
            <Trash2 /> Remover chave
          </BotaoAcao>
        </div>
      ) : null}
    </div>
  );
}
