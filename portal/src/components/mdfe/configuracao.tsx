"use client";

import * as React from "react";
import { PlugZap } from "lucide-react";
import { BotaoAcao, BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Alerta } from "@/components/ui/feedback";
import { Campo, Checkbox, Input, Select, Textarea } from "@/components/ui/form";
import { salvarConfiguracaoMdfe, testarConexaoMdfe } from "@/lib/mdfe-emissao/acoes";
import { AMBIENTE_MDFE } from "@/lib/mdfe-emissao/rotulos";
import type { OpcaoEstabelecimento } from "@/components/cte/configuracao";

export interface ConfigMdfe {
  ativa: boolean;
  ambiente: "homologacao" | "producao";
  emitente_id: string | null;
  serie: number;
  proximo_numero_homologacao: number;
  proximo_numero_producao: number;
  rntrc: string | null;
  seguradora_nome: string | null;
  seguradora_cnpj: string | null;
  apolice: string | null;
  recebimento_tipo: "pix" | "banco" | "ipef" | null;
  recebimento_pix: string | null;
  recebimento_banco: string | null;
  recebimento_agencia: string | null;
  recebimento_ipef_cnpj: string | null;
  autorizar_escritorio_xml: boolean;
  informacoes_padrao: string | null;
  autorizacao_texto: string | null;
}

export function FormConfiguracaoMdfe({ empresaId, cfg, estabelecimentos }: { empresaId: string; cfg: ConfigMdfe; estabelecimentos: OpcaoEstabelecimento[] }) {
  const [ambiente, setAmbiente] = React.useState(cfg.ambiente);
  const [recebimento, setRecebimento] = React.useState<string>(cfg.recebimento_tipo ?? "");
  return (
    <FormularioAcao acao={salvarConfiguracaoMdfe.bind(null, empresaId)} manterAoErrar className="space-y-5">
      {({ estado, pendente }) => {
        const e = estado.erros ?? {};
        return (
          <>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox name="ativa" defaultChecked={cfg.ativa} className="mt-0.5" />
              <span>
                <strong>Emissão de MDF-e ligada</strong>
                <span className="block text-xs text-muted-foreground">
                  Com a emissão ligada, quem emite CT-e emite o MDF-e da viagem. O portal só liga com o certificado válido, o estabelecimento, o RNTRC, a seguradora com a
                  apólice e a autorização do cliente. Desligada, o cliente ainda confere o MDF-e (prévia sem valor fiscal), mas nada vai para a SEFAZ.
                </span>
              </span>
            </label>

            <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              <Campo rotulo="Ambiente" htmlFor="ambiente" ajuda={AMBIENTE_MDFE[ambiente].ajuda}>
                <Select id="ambiente" name="ambiente" value={ambiente} onChange={(ev) => setAmbiente(ev.target.value as typeof ambiente)}>
                  <option value="homologacao">{AMBIENTE_MDFE.homologacao.rotulo}</option>
                  <option value="producao">{AMBIENTE_MDFE.producao.rotulo}</option>
                </Select>
              </Campo>
              <Campo rotulo="RNTRC (registro na ANTT)" htmlFor="rntrc" obrigatorio erro={e.rntrc} ajuda="8 números. Normalmente o mesmo do CT-e.">
                <Input id="rntrc" name="rntrc" inputMode="numeric" maxLength={8} defaultValue={cfg.rntrc ?? ""} />
              </Campo>
              <Campo rotulo="Estabelecimento que emite" htmlFor="emitente_id" className="sm:col-span-2" ajuda="Inscrição estadual e endereço que saem no MDF-e (o mesmo cadastro da NF-e e do CT-e).">
                <Select id="emitente_id" name="emitente_id" defaultValue={cfg.emitente_id ?? ""}>
                  <option value="">Escolha...</option>
                  {estabelecimentos.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nome} — IE {x.inscricao_estadual} — {x.municipio}/{x.uf}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo rotulo="Série do MDF-e" htmlFor="serie" erro={e.serie} ajuda="Normalmente 1 (de 0 a 999).">
                <Input id="serie" name="serie" inputMode="numeric" maxLength={3} defaultValue={String(cfg.serie)} />
              </Campo>
              <Campo
                rotulo="Próximo número (produção)"
                htmlFor="proximo_numero_producao"
                erro={e.proximo_numero_producao}
                ajuda="Se a empresa já emitia MDF-e em outro programa, informe o número seguinte ao último emitido nesta série."
              >
                <Input id="proximo_numero_producao" name="proximo_numero_producao" inputMode="numeric" maxLength={9} defaultValue={String(cfg.proximo_numero_producao)} />
              </Campo>
              <Campo rotulo="Próximo número (teste)" htmlFor="proximo_numero_homologacao" erro={e.proximo_numero_homologacao}>
                <Input id="proximo_numero_homologacao" name="proximo_numero_homologacao" inputMode="numeric" maxLength={9} defaultValue={String(cfg.proximo_numero_homologacao)} />
              </Campo>
            </div>

            <fieldset className="space-y-3 rounded-lg border border-border p-4">
              <legend className="px-1 text-sm font-medium">Seguro da carga (obrigatório para a transportadora)</legend>
              <div className="grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
                <Campo rotulo="Seguradora" htmlFor="seguradora_nome" erro={e.seguradora_nome} ajuda="Até 30 letras (abrevie se preciso).">
                  <Input id="seguradora_nome" name="seguradora_nome" maxLength={30} defaultValue={cfg.seguradora_nome ?? ""} />
                </Campo>
                <Campo rotulo="CNPJ da seguradora" htmlFor="seguradora_cnpj" erro={e.seguradora_cnpj}>
                  <Input id="seguradora_cnpj" name="seguradora_cnpj" inputMode="numeric" maxLength={18} defaultValue={cfg.seguradora_cnpj ?? ""} />
                </Campo>
                <Campo rotulo="Número da apólice" htmlFor="apolice" erro={e.apolice} ajuda="Apólice do RCTR-C.">
                  <Input id="apolice" name="apolice" maxLength={20} defaultValue={cfg.apolice ?? ""} />
                </Campo>
              </div>
              <p className="text-xs text-muted-foreground">O número da averbação muda a cada viagem: quem emite informa no MDF-e (vem da seguradora ao averbar o CT-e).</p>
            </fieldset>

            <fieldset className="space-y-3 rounded-lg border border-border p-4">
              <legend className="px-1 text-sm font-medium">Como a transportadora recebe o frete</legend>
              <p className="text-xs text-muted-foreground">
                Desde 2025, o MDF-e de carga lotação (um só CT-e) leva o pagamento do frete com a conta de recebimento (exigência da ANTT).
              </p>
              <div className="grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
                <Campo rotulo="Forma" htmlFor="recebimento_tipo">
                  <Select id="recebimento_tipo" name="recebimento_tipo" value={recebimento} onChange={(ev) => setRecebimento(ev.target.value)}>
                    <option value="">Não informado</option>
                    <option value="pix">Chave PIX</option>
                    <option value="banco">Banco e agência</option>
                    <option value="ipef">Instituição de pagamento eletrônico do frete (IPEF)</option>
                  </Select>
                </Campo>
                {recebimento === "pix" ? (
                  <Campo rotulo="Chave PIX" htmlFor="recebimento_pix" className="sm:col-span-2">
                    <Input id="recebimento_pix" name="recebimento_pix" maxLength={60} defaultValue={cfg.recebimento_pix ?? ""} />
                  </Campo>
                ) : recebimento === "banco" ? (
                  <>
                    <Campo rotulo="Número do banco" htmlFor="recebimento_banco" ajuda="Ex.: 001, 104, 341.">
                      <Input id="recebimento_banco" name="recebimento_banco" inputMode="numeric" maxLength={5} defaultValue={cfg.recebimento_banco ?? ""} />
                    </Campo>
                    <Campo rotulo="Agência" htmlFor="recebimento_agencia">
                      <Input id="recebimento_agencia" name="recebimento_agencia" inputMode="numeric" maxLength={10} defaultValue={cfg.recebimento_agencia ?? ""} />
                    </Campo>
                  </>
                ) : recebimento === "ipef" ? (
                  <Campo rotulo="CNPJ da IPEF" htmlFor="recebimento_ipef_cnpj" className="sm:col-span-2">
                    <Input id="recebimento_ipef_cnpj" name="recebimento_ipef_cnpj" inputMode="numeric" maxLength={18} defaultValue={cfg.recebimento_ipef_cnpj ?? ""} />
                  </Campo>
                ) : null}
              </div>
            </fieldset>

            <label className="flex items-start gap-2 text-sm">
              <Checkbox name="autorizar_escritorio_xml" defaultChecked={cfg.autorizar_escritorio_xml} className="mt-0.5" />
              <span>
                Autorizar o escritório a baixar o XML na SEFAZ
                <span className="block text-xs text-muted-foreground">O CNPJ do escritório vai no MDF-e (campo autXML).</span>
              </span>
            </label>
            <Campo rotulo="Observações padrão" htmlFor="informacoes_padrao" ajuda="Saem em todos os MDF-e.">
              <Textarea id="informacoes_padrao" name="informacoes_padrao" rows={2} maxLength={2000} defaultValue={cfg.informacoes_padrao ?? ""} />
            </Campo>
            <Campo
              rotulo="Autorização do cliente"
              htmlFor="autorizacao_texto"
              obrigatorio={!cfg.autorizacao_texto}
              erro={e.autorizacao_texto}
              ajuda={
                cfg.autorizacao_texto
                  ? `Registrada: “${cfg.autorizacao_texto}”. Preencha só para registrar uma nova.`
                  : "Como o cliente autorizou o portal a emitir MDF-e com o certificado digital da empresa (ex.: e-mail do sócio de 17/12/2026). Obrigatório para ligar."
              }
            >
              <Textarea id="autorizacao_texto" name="autorizacao_texto" rows={2} maxLength={2000} />
            </Campo>

            {ambiente === "producao" ? (
              <Alerta tom="alerta">Em produção, o MDF-e tem valor fiscal. Emita antes ao menos um MDF-e de teste (homologação), encerre-o e confira o DAMDFE.</Alerta>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <BotaoAcao acao={testarConexaoMdfe.bind(null, empresaId)} variante="contorno" type="button">
                <PlugZap /> Testar conexão com a SEFAZ
              </BotaoAcao>
              <BotaoEnviar pendente={pendente}>Salvar configuração</BotaoEnviar>
            </div>
          </>
        );
      }}
    </FormularioAcao>
  );
}
