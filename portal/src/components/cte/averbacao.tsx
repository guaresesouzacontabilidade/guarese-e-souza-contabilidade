"use client";

import { PlugZap, ShieldCheck } from "lucide-react";
import { BotaoAcao, BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alerta } from "@/components/ui/feedback";
import { Campo, Input } from "@/components/ui/form";
import { averbarCteAgora, ligarAverbePorto, removerAverbePorto, salvarCredencialAverbePorto, testarAverbePorto } from "@/lib/averbacao/acoes";
import { formatarDataHora } from "@/lib/formatos";

export interface ConfigAverbacao {
  ativa: boolean;
  usuario_final: string | null;
  testada_em: string | null;
  teste_ok: boolean | null;
  teste_erro: string | null;
}

/** Configuração do escritório: credencial de API do AverbePorto, teste e ligar. */
export function ConfigAverbePorto({ empresaId, cfg }: { empresaId: string; cfg: ConfigAverbacao | null }) {
  const cadastrada = Boolean(cfg?.usuario_final);
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Averbação do seguro na Porto Seguro (AverbePorto)</CardTitle>
          <CardDescription>
            Cada CT-e autorizado é enviado sozinho à Porto Seguro, e o número da averbação volta para o portal e já entra no MDF-e. Sem isso, a averbação é feita fora e o número é
            digitado.
          </CardDescription>
        </div>
        <Badge variante={cfg?.ativa ? "sucesso" : cadastrada ? (cfg?.teste_ok ? "info" : "alerta") : "neutro"}>
          {cfg?.ativa ? "Ligada" : cadastrada ? (cfg?.teste_ok ? "Testada, desligada" : "Credencial sem teste") : "Desconectada"}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {!cadastrada ? (
          <div className="rounded-lg border border-border p-3 text-sm">
            <p className="font-medium">Como conseguir a credencial (quem faz é a transportadora)</p>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>Entrar em www.averbeporto.com.br com o usuário e a senha que a Porto Seguro enviou.</li>
              <li>Trocar a senha inicial, se ainda não trocou, e entrar de novo.</li>
              <li>
                Abrir <strong>Cadastro do Usuário</strong> e, em <strong>Credencial do Web Service API</strong>, gerar a credencial.
              </li>
              <li>Anotar o usuário e a senha que aparecem: eles só são mostrados uma vez. Colar os dois aqui embaixo.</li>
            </ol>
          </div>
        ) : null}
        {cfg?.teste_ok === false && cfg.teste_erro ? <Alerta tom="perigo">Último teste: {cfg.teste_erro}</Alerta> : null}
        <FormularioAcao acao={salvarCredencialAverbePorto.bind(null, empresaId)} manterAoErrar className="space-y-4">
          {({ estado, pendente }) => (
            <>
              <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
                <Campo
                  rotulo="Usuário da Credencial de API"
                  htmlFor="avb-usuario"
                  obrigatorio
                  erro={estado.erros?.usuario}
                  ajuda={cadastrada ? `Guardado: termina em ${cfg!.usuario_final}. Preencha só para trocar.` : undefined}
                >
                  <Input id="avb-usuario" name="usuario" autoComplete="off" maxLength={80} />
                </Campo>
                <Campo rotulo="Senha da Credencial de API" htmlFor="avb-senha" obrigatorio erro={estado.erros?.senha} ajuda="Não é a senha de entrar no site. Fica guardada cifrada e não aparece de novo.">
                  <Input id="avb-senha" name="senha" type="password" autoComplete="new-password" maxLength={100} />
                </Campo>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {cfg?.testada_em ? <span className="mr-auto text-xs text-muted-foreground">Último teste: {formatarDataHora(cfg.testada_em)}</span> : null}
                {cadastrada ? (
                  <BotaoAcao variante="fantasma" acao={() => removerAverbePorto(empresaId)} confirmar={{ titulo: "Remover a credencial do AverbePorto?", descricao: "A averbação automática fica desconectada.", textoConfirmar: "Remover", perigo: true }}>
                    Remover
                  </BotaoAcao>
                ) : null}
                <BotaoEnviar pendente={pendente} variante="contorno">
                  {cadastrada ? "Trocar credencial" : "Guardar credencial"}
                </BotaoEnviar>
                {cadastrada ? (
                  <BotaoAcao variante="contorno" acao={() => testarAverbePorto(empresaId)}>
                    <PlugZap /> Testar conexão
                  </BotaoAcao>
                ) : null}
                {cadastrada && cfg?.teste_ok ? (
                  <BotaoAcao acao={() => ligarAverbePorto(empresaId, !cfg.ativa)} variante={cfg.ativa ? "contorno" : "primario"}>
                    {cfg.ativa ? "Desligar" : "Ligar averbação automática"}
                  </BotaoAcao>
                ) : null}
              </div>
            </>
          )}
        </FormularioAcao>
      </CardContent>
    </Card>
  );
}

/** No CT-e autorizado: a averbação e o botão para averbar (ou tentar de novo). */
export function AverbacaoDoCte({ empresaId, cteId, numero, em, erro, ligada, podeAverbar }: { empresaId: string; cteId: string; numero: string | null; em: string | null; erro: string | null; ligada: boolean; podeAverbar: boolean }) {
  if (numero) {
    return (
      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <ShieldCheck className="size-4 text-sucesso" />
        <span>
          Averbado na Porto Seguro: <span className="break-all font-mono text-xs">{numero}</span>
          {em ? <span className="text-muted-foreground"> em {formatarDataHora(em)}</span> : null}
        </span>
      </p>
    );
  }
  if (!ligada) return null;
  return (
    <div className="mt-3 space-y-2">
      {erro ? <Alerta tom="alerta">Seguro ainda não averbado: {erro}</Alerta> : <p className="text-sm text-muted-foreground">Seguro ainda não averbado na Porto Seguro.</p>}
      {podeAverbar ? (
        <BotaoAcao tamanho="sm" variante="contorno" acao={() => averbarCteAgora(empresaId, cteId)}>
          <ShieldCheck /> Averbar na Porto Seguro
        </BotaoAcao>
      ) : null}
    </div>
  );
}
