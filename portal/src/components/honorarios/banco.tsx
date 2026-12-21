"use client";

import * as React from "react";
import { Landmark, PlugZap, Power, RefreshCw, Trash2 } from "lucide-react";
import { BotaoAcao, BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Campo, Input, Select } from "@/components/ui/form";
import { Alerta } from "@/components/ui/feedback";
import { conferirCobrancaNoBanco, ligarBanco, removerBanco, salvarCredenciaisBanco, testarBanco } from "@/lib/honorarios/acoes-banco";

type Banco = "inter" | "sicredi";

const TEXTOS: Record<Banco, { homologacao: string; certificado: string; ajudaCertificado: string; nome: string }> = {
  inter: {
    nome: "Inter",
    homologacao: "Sandbox (teste do Inter, sem dinheiro de verdade)",
    certificado: "Certificado da integração (.crt)",
    ajudaCertificado: "Integrar → Minhas integrações → Download chave e certificado",
  },
  sicredi: {
    nome: "Sicredi",
    homologacao: "Homologação (teste do Sicredi)",
    certificado: "Certificado assinado pelo Sicredi",
    ajudaCertificado: ".cer, .crt ou .pem (baixado no Portal do Desenvolvedor)",
  },
};

export function FormBanco({ cadastrado, bancoAtual }: { cadastrado: boolean; bancoAtual: Banco | null }) {
  const [banco, setBanco] = React.useState<Banco>(bancoAtual ?? "inter");
  const [ambiente, setAmbiente] = React.useState("producao");
  const t = TEXTOS[banco];
  return (
    <FormularioAcao acao={salvarCredenciaisBanco} manterAoErrar className="space-y-4">
      {({ estado, pendente }) => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Banco" htmlFor="bp-banco" erro={estado.erros?.banco}>
              <Select id="bp-banco" name="banco" value={banco} onChange={(e) => setBanco(e.target.value as Banco)}>
                <option value="inter">Banco Inter (Inter Empresas)</option>
                <option value="sicredi">Sicredi</option>
              </Select>
            </Campo>
            <Campo rotulo="Ambiente" htmlFor="bp-amb">
              <Select id="bp-amb" name="ambiente" value={ambiente} onChange={(e) => setAmbiente(e.target.value)}>
                <option value="producao">Produção (cobranças reais)</option>
                <option value="homologacao">{t.homologacao}</option>
              </Select>
            </Campo>
          </div>
          {banco === "sicredi" && ambiente === "homologacao" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Endereço do token (homologação)" htmlFor="bp-tk">
                <Input id="bp-tk" name="url_token" placeholder="https://..." />
              </Campo>
              <Campo rotulo="Endereço da API (homologação)" htmlFor="bp-api" erro={estado.erros?.url_api}>
                <Input id="bp-api" name="url_api" placeholder="https://.../api/v2" />
              </Campo>
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Client ID" htmlFor="bp-id" erro={estado.erros?.client_id}>
              <Input id="bp-id" name="client_id" autoComplete="off" />
            </Campo>
            <Campo rotulo="Client Secret" htmlFor="bp-secret" erro={estado.erros?.client_secret}>
              <Input id="bp-secret" name="client_secret" type="password" autoComplete="new-password" />
            </Campo>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo={t.certificado} htmlFor="bp-cert" erro={estado.erros?.certificado} ajuda={t.ajudaCertificado}>
              <Input id="bp-cert" name="certificado" type="file" accept=".cer,.crt,.pem,.der" />
            </Campo>
            <Campo rotulo="Chave privada" htmlFor="bp-chave" erro={estado.erros?.chave} ajuda=".key ou .pem (a do mesmo certificado)">
              <Input id="bp-chave" name="chave" type="file" accept=".key,.pem" />
            </Campo>
          </div>
          {banco === "inter" ? (
            <Campo
              rotulo="Conta corrente (opcional)"
              htmlFor="bp-conta"
              erro={estado.erros?.conta_corrente}
              ajuda="Só se a integração tiver acesso a mais de uma conta: os números com o dígito, sem zeros à esquerda."
            >
              <Input id="bp-conta" name="conta_corrente" inputMode="numeric" autoComplete="off" className="sm:max-w-60" />
            </Campo>
          ) : null}
          {estado.mensagem && !estado.ok ? <Alerta tom="perigo">{estado.mensagem}</Alerta> : null}
          <div className="flex justify-end">
            <BotaoEnviar pendente={pendente} textoPendente="Guardando...">
              <Landmark /> {cadastrado ? "Trocar credenciais" : "Guardar credenciais"}
            </BotaoEnviar>
          </div>
        </>
      )}
    </FormularioAcao>
  );
}

export function AcoesBanco({ banco, testeOk, ativo }: { banco: Banco | null; testeOk: boolean; ativo: boolean }) {
  if (!banco) return null;
  const nome = TEXTOS[banco].nome;
  return (
    <div className="flex flex-wrap gap-2">
      <BotaoAcao variante="contorno" acao={() => testarBanco()}>
        <PlugZap /> Testar conexão
      </BotaoAcao>
      {testeOk ? (
        <BotaoAcao
          variante={ativo ? "fantasma" : "primario"}
          acao={() => ligarBanco(!ativo)}
          confirmar={
            ativo
              ? undefined
              : { titulo: "Ligar a confirmação automática?", descricao: `As próximas cobranças enviadas serão criadas no ${nome}, e o pagamento dará baixa sozinho, com o recibo.`, textoConfirmar: "Ligar" }
          }
        >
          <Power /> {ativo ? "Desligar" : "Ligar a confirmação automática"}
        </BotaoAcao>
      ) : null}
      <BotaoAcao variante="fantasma" acao={() => removerBanco()} confirmar={{ titulo: `Apagar as credenciais do ${nome}?`, descricao: "A confirmação automática para e volta o Pix comum.", textoConfirmar: "Apagar", perigo: true }}>
        <Trash2 /> Apagar credenciais
      </BotaoAcao>
    </div>
  );
}

export function ConferirNoBanco({ id, criar }: { id: string; criar: boolean }) {
  return (
    <BotaoAcao variante="contorno" tamanho="sm" acao={() => conferirCobrancaNoBanco(id)}>
      <RefreshCw /> {criar ? "Criar no banco agora" : "Conferir pagamento no banco"}
    </BotaoAcao>
  );
}
