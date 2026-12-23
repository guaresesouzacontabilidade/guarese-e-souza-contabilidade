import "server-only";
import { ErroConexao, requisitar, type Credencial } from "@/lib/notas-automaticas/transporte";
import { lerRetornoAntt, type AmbienteCiot, type RetornoAntt } from "./declaracao";

/**
 * Conversa com a ANTT (web service PEF) usando o certificado digital da
 * própria transportadora (HTTPS com autenticação mútua). Endereços do
 * Documento de Contrato de Serviço do PEF v1.2. Nada é simulado: sem
 * certificado, sem a chave do gerador ou com a integração desligada, as
 * funções devolvem erro explicando o que falta.
 */
const BASES: Record<AmbienteCiot, string> = {
  homologacao: "https://appservices-hml.antt.gov.br/pefServices/api",
  producao: "https://appservices.antt.gov.br/pefServices/api",
};

export type ServicoAntt =
  | "ConsultarSituacaoTransportador"
  | "ConsultarFrotaTransportador"
  | "DeclaracaoOperacaoTransporte"
  | "CancelamentoOperacaoTransporte"
  | "EncerramentoOperacaoTransporte"
  | "ConsultarCIOTGerado";

export interface ConexaoAntt {
  ambiente: AmbienteCiot;
  credencial: Credencial;
  /** Só nos testes automáticos */
  base?: string;
  ca?: string[];
}

export async function chamarAntt(c: ConexaoAntt, servico: ServicoAntt, corpo: Record<string, unknown>): Promise<RetornoAntt> {
  const r = await requisitar(`${c.base ?? BASES[c.ambiente]}/${servico}`, {
    metodo: "POST",
    credencial: c.credencial,
    corpo: JSON.stringify(corpo),
    cabecalhos: { "Content-Type": "application/json", Accept: "application/json" },
    tempoLimiteMs: 45_000,
    ca: c.ca,
    icpBrasil: !c.base,
  });
  if (r.status === 401 || r.status === 403 || r.status === 495 || r.status === 496) {
    throw new ErroConexao("A ANTT recusou o certificado digital da empresa (confira se é o e-CNPJ da transportadora e se está válido).", "certificado");
  }
  if (!/^\s*[{[]/.test(r.corpo)) throw new ErroConexao(`A ANTT respondeu com erro (HTTP ${r.status}). Tente de novo em alguns minutos.`, `http_${r.status}`);
  return lerRetornoAntt(r.corpo);
}

/**
 * Identificador da operação (12 números), que a ANTT exige gerado pelo
 * serviço dela (o mesmo que a biblioteca "GeradorCIOT" distribuída pela ANTT
 * chama). A chave de acesso desse serviço fica na hospedagem
 * (ANTT_CIOT_GERADOR_CHAVE), nunca no navegador.
 */
const GERADOR = "https://mtcuybq605.execute-api.sa-east-1.amazonaws.com/api-ciot-prd/GeradorCIOT";

export async function obterIdentificadorCiot(documento: string, opcoes: { chave: string; base?: string; buscar?: typeof fetch }): Promise<string> {
  const buscar = opcoes.buscar ?? fetch;
  const base = opcoes.base ?? GERADOR;
  const ler = async (r: Response) => {
    const t = await r.text();
    if (!r.ok) throw new ErroConexao(`O gerador de identificador da ANTT respondeu com erro (HTTP ${r.status}).`, `http_${r.status}`);
    try {
      return JSON.parse(t) as Record<string, unknown>;
    } catch {
      throw new ErroConexao("O gerador de identificador da ANTT devolveu uma resposta que não deu para ler.", "resposta");
    }
  };
  const sinal = () => AbortSignal.timeout(30_000);
  let token: unknown;
  let ciot: unknown;
  try {
    token = (await ler(await buscar(`${base}/token`, { method: "POST", headers: { chave: opcoes.chave, "Content-Type": "application/json", Accept: "application/json" }, body: "{}", signal: sinal() }))).token;
    if (typeof token !== "string" || !token) throw new ErroConexao("O gerador de identificador da ANTT não autorizou o acesso.", "token");
    const j = await ler(
      await buscar(`${base}/gerar`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ cpfCnpj: documento }),
        signal: sinal(),
      }),
    );
    const dados = (j.dados ?? j.Dados) as Record<string, unknown> | undefined;
    ciot = dados?.ciot ?? dados?.CIOT;
  } catch (e) {
    if (e instanceof ErroConexao) throw e;
    throw new ErroConexao("Não foi possível falar com o gerador de identificador da ANTT.", "rede");
  }
  const id = String(ciot ?? "").replace(/\D/g, "");
  if (!/^\d{12}$/.test(id)) throw new ErroConexao("O gerador da ANTT não devolveu o identificador da operação.", "identificador");
  return id;
}
