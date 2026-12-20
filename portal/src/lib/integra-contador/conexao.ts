import "server-only";
import { certificadoValidoDoEscritorio } from "@/lib/assinatura/escritorio";
import { decifrar } from "@/lib/notas-automaticas/cripto";
import { requisitar } from "@/lib/notas-automaticas/transporte";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { cabecalhosAutenticacao, lerDasGerado, lerTokens, pedidoGerarDas, URL_AUTENTICACAO, URL_EMITIR, type DasGerado, type Tokens } from "./servicos";

/**
 * Conexão com o Integra Contador (Serpro). Desligado até o administrador
 * cadastrar as chaves e ligar; a conexão usa o certificado A1 do escritório
 * (o mesmo dos recibos). Nada é simulado: sem contrato, chaves ou
 * certificado, devolve o motivo.
 */

let cache: { chave: string; tokens: Tokens } | null = null;

export async function situacaoIntegra(): Promise<{ ativo: boolean; motivo: string | null }> {
  const admin = criarClienteAdmin();
  const [{ data: cfg }, { data: seg }] = await Promise.all([
    admin.from("integra_contador").select("ativo").eq("id", 1).maybeSingle(),
    admin.from("integra_contador_segredo").select("id").eq("id", 1).maybeSingle(),
  ]);
  if (!seg) return { ativo: false, motivo: "O Integra Contador (Serpro) está desconectado: faltam as chaves do contrato." };
  if (!cfg?.ativo) return { ativo: false, motivo: "O Integra Contador (Serpro) está desligado nas configurações do escritório." };
  return { ativo: true, motivo: null };
}

async function chaves(): Promise<{ key: string; secret: string }> {
  const { data } = await criarClienteAdmin().from("integra_contador_segredo").select("consumer_key_cifrada, consumer_secret_cifrada").eq("id", 1).maybeSingle();
  if (!data) throw new Error("Cadastre a Consumer Key e a Consumer Secret do Integra Contador.");
  try {
    return { key: decifrar(data.consumer_key_cifrada), secret: decifrar(data.consumer_secret_cifrada) };
  } catch {
    throw new Error("Não foi possível abrir as chaves guardadas (a chave de criptografia do servidor mudou?). Cadastre de novo.");
  }
}

async function credencialEscritorio() {
  const cert = await certificadoValidoDoEscritorio();
  if (!("credencial" in cert)) throw new Error(cert.erro ? `Certificado do escritório: ${cert.erro}.` : "Cadastre o certificado digital (e-CNPJ A1) do escritório em Configurações.");
  return cert.credencial;
}

/** Pede as chaves de acesso ao Serpro (guardadas até vencer). */
export async function autenticar(forcar = false): Promise<Tokens> {
  const { key, secret } = await chaves();
  if (!forcar && cache && cache.chave === key && cache.tokens.expiraEm > Date.now()) return cache.tokens;
  const resp = await requisitar(URL_AUTENTICACAO, {
    metodo: "POST",
    credencial: await credencialEscritorio(),
    corpo: "grant_type=client_credentials",
    cabecalhos: cabecalhosAutenticacao(key, secret),
    tempoLimiteMs: 30_000,
    icpBrasil: true,
  });
  if (resp.status === 401 || resp.status === 403) throw new Error("O Serpro recusou as chaves ou o certificado do escritório (confira o contrato do Integra Contador).");
  if (resp.status >= 400) throw new Error(`O Serpro não respondeu a autenticação (HTTP ${resp.status}).`);
  const tokens = lerTokens(resp.corpo);
  cache = { chave: key, tokens };
  return tokens;
}

async function escritorioCnpj(): Promise<string> {
  const { data } = await criarClienteAdmin().from("escritorio").select("cnpj").eq("id", 1).maybeSingle();
  const cnpj = (data?.cnpj ?? "").replace(/\D/g, "");
  if (cnpj.length !== 14) throw new Error("Cadastre o CNPJ do escritório em Configurações.");
  return cnpj;
}

/** PGDAS-D "Gerar DAS" com multa e juros até a data de pagamento. */
export async function gerarDasAtualizado(d: { contribuinte: string; competencia: string; dataConsolidacao: string }): Promise<DasGerado> {
  const corpo = JSON.stringify(pedidoGerarDas({ ...d, escritorioCnpj: await escritorioCnpj() }));
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const t = await autenticar(tentativa > 0);
    const resp = await requisitar(URL_EMITIR, {
      metodo: "POST",
      credencial: await credencialEscritorio(),
      corpo,
      cabecalhos: { Authorization: `Bearer ${t.accessToken}`, jwt_token: t.jwtToken, "Content-Type": "application/json", Accept: "application/json" },
      tempoLimiteMs: 60_000,
      icpBrasil: true,
    });
    if (resp.status === 401 && tentativa === 0) continue;
    if (resp.status >= 500) throw new Error(`O Serpro está fora do ar agora (HTTP ${resp.status}). Tente de novo mais tarde.`);
    return lerDasGerado(resp.corpo);
  }
  throw new Error("O Serpro recusou o acesso.");
}
