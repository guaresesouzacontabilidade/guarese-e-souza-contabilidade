"use client";

import * as React from "react";
import { RefreshCw, Replace, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Campo, Input, Select } from "@/components/ui/form";
import { gerarDasPeloSerpro, pedirGuiaAtualizada, substituirGuia } from "@/lib/guias/acoes";

/** Cliente: pedir a guia atualizada (abre ou volta para a solicitação desta guia). */
export function BotaoPedirGuiaAtualizada({ empresaId, guiaId }: { empresaId: string; guiaId: string }) {
  const [pendente, iniciar] = React.useTransition();
  const [erro, setErro] = React.useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-start">
      <Button
        tamanho="sm"
        variante="contorno"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            setErro(null);
            try {
              const r = await pedirGuiaAtualizada(empresaId, guiaId);
              if (r && !r.ok) setErro(r.mensagem ?? "Não foi possível pedir agora.");
            } catch (e) {
              if (e && typeof e === "object" && "digest" in e && String((e as { digest?: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
              setErro("Sem conexão com o portal agora. Tente de novo.");
            }
          })
        }
      >
        <RefreshCw /> {pendente ? "Pedindo..." : "Pedir guia atualizada"}
      </Button>
      {erro ? <span className="mt-1 text-xs text-perigo">{erro}</span> : null}
    </span>
  );
}

/** Escritório: escolher, entre as guias já publicadas, a que substitui a vencida. */
export function FormTrocarGuia({ empresaId, guiaAntigaId, opcoes }: { empresaId: string; guiaAntigaId: string; opcoes: { id: string; rotulo: string }[] }) {
  const acao = substituirGuia.bind(null, empresaId, guiaAntigaId);
  if (!opcoes.length) return <p className="text-sm text-muted-foreground">Nenhuma guia nova publicada ainda para esta empresa.</p>;
  return (
    <FormularioAcao acao={acao} className="space-y-3">
      {({ estado, pendente }) => (
        <>
          {estado.mensagem && !estado.ok ? <p className="text-sm text-perigo">{estado.mensagem}</p> : null}
          <Campo rotulo="Guia nova (já publicada)" htmlFor="guia-nova" erro={estado.erros?.guia_nova}>
            <Select id="guia-nova" name="guia_nova" defaultValue="">
              <option value="" disabled>
                Escolha a guia
              </option>
              {opcoes.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.rotulo}
                </option>
              ))}
            </Select>
          </Campo>
          <BotaoEnviar pendente={pendente} textoPendente="Trocando...">
            <Replace /> Trocar pela guia escolhida
          </BotaoEnviar>
        </>
      )}
    </FormularioAcao>
  );
}

/** Escritório: gerar o DAS atualizado pelo Integra Contador (Serpro). */
export function FormGerarDasSerpro({ empresaId, guiaAntigaId, hoje }: { empresaId: string; guiaAntigaId: string; hoje: string }) {
  const acao = gerarDasPeloSerpro.bind(null, empresaId, guiaAntigaId);
  return (
    <FormularioAcao acao={acao} className="space-y-3">
      {({ estado, pendente }) => (
        <>
          {estado.mensagem && !estado.ok ? <p className="text-sm text-perigo">{estado.mensagem}</p> : null}
          <Campo rotulo="Data em que o cliente vai pagar" htmlFor="das-data" erro={estado.erros?.data}>
            <Input id="das-data" name="data" type="date" min={hoje} defaultValue={hoje} />
          </Campo>
          <BotaoEnviar pendente={pendente} textoPendente="Gerando no Serpro...">
            <Zap /> Gerar o DAS atualizado no Serpro
          </BotaoEnviar>
        </>
      )}
    </FormularioAcao>
  );
}
