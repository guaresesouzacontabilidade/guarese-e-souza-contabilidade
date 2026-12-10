"use client";

import { BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Checkbox } from "@/components/ui/form";
import type { ResultadoAcao } from "@/lib/acoes";

/** Cadastro da empresa → Ferramentas: se os clientes desta empresa podem usar "Manter conectado neste aparelho". */
export function ManterConectadoEmpresa({
  acao,
  permite,
  podeEditar,
}: {
  acao: (anterior: ResultadoAcao, fd: FormData) => Promise<ResultadoAcao>;
  permite: boolean;
  podeEditar: boolean;
}) {
  return (
    <FormularioAcao acao={acao} className="space-y-4">
      {({ pendente }) => (
        <>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3">
            <Checkbox name="permite" value="1" defaultChecked={permite} disabled={!podeEditar} className="mt-0.5" />
            <span className="text-sm">
              <span className="font-medium">Permitir “Manter conectado neste aparelho”</span>
              <span className="block text-xs text-muted-foreground">
                O cliente marca a opção ao entrar e, naquele aparelho, o portal abre sem senha por 30 dias (renovados a cada uso). Desmarque se a
                empresa usa um computador compartilhado por várias pessoas: os aparelhos já mantidos deixam de ficar conectados e, ao fechar o portal,
                a senha volta a ser pedida.
              </span>
            </span>
          </label>
          <p className="text-xs text-muted-foreground">A equipe do escritório sempre entra com a senha, em qualquer empresa.</p>
          {podeEditar ? <BotaoEnviar pendente={pendente}>Salvar</BotaoEnviar> : null}
        </>
      )}
    </FormularioAcao>
  );
}
