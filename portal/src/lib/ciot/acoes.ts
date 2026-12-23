"use server";

import { z } from "zod";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { falha, falhaValidacao, sucesso, type ResultadoAcao } from "@/lib/acoes";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { credencialDaEmpresa } from "@/lib/nfse-emissao/emitir";
import { envServidor } from "@/lib/env-servidor";
import { atualizarTelasDaEmpresa } from "@/lib/atualizar-telas";
import { ErroConexao } from "@/lib/notas-automaticas/transporte";
import { chamarAntt, obterIdentificadorCiot, type ConexaoAntt } from "./antt";
import { ciotDoMdfe, montarDeclaracaoCiot, rntrc9, type AmbienteCiot } from "./declaracao";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DESLIGADO = "O CIOT direto na ANTT está desconectado para esta empresa. O escritório liga em MDF-e → Configurar emissão.";

async function contexto(empresaId: string, permissao: "cte.emitir" | "cte.configurar") {
  if (!UUID.test(empresaId)) return null;
  const ctx = await obterContextoEmpresa(empresaId);
  return ctx.pode(permissao) ? ctx : null;
}

const texto = (e: unknown) => (e instanceof ErroConexao || e instanceof Error ? e.message : "Não foi possível falar com a ANTT.");

/** Conexão com a ANTT com o certificado da empresa; erro explicando o que falta. */
async function conexao(empresaId: string, exigirLigado: boolean): Promise<{ c: ConexaoAntt; rntrc: string } | { erro: string }> {
  if (envServidor.notasSemRede()) return { erro: "A conexão com a ANTT está desligada neste ambiente (demonstração)." };
  const admin = criarClienteAdmin();
  const { data: cfg } = await admin.from("mdfe_config").select("rntrc, ciot_antt_ativo, ciot_antt_ambiente").eq("empresa_id", empresaId).maybeSingle();
  if (!cfg?.rntrc) return { erro: "Configure antes o MDF-e da empresa (com o RNTRC)." };
  if (exigirLigado && !cfg.ciot_antt_ativo) return { erro: DESLIGADO };
  const cred = await credencialDaEmpresa(admin, empresaId);
  if ("erro" in cred) return { erro: cred.erro };
  return { c: { ambiente: cfg.ciot_antt_ambiente as AmbienteCiot, credencial: cred.credencial }, rntrc: cfg.rntrc };
}

// -----------------------------------------------------------------------------
// Configuração (escritório)
// -----------------------------------------------------------------------------

export async function salvarCiotAntt(empresaId: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.configurar");
  if (!ctx) return falha("Somente a equipe do escritório configura o CIOT.");
  const ambiente = fd.get("ciot_antt_ambiente") === "producao" ? "producao" : "homologacao";
  const ativo = fd.get("ciot_antt_ativo") === "on";
  const admin = criarClienteAdmin();
  const { data, error } = await admin.from("mdfe_config").update({ ciot_antt_ativo: ativo, ciot_antt_ambiente: ambiente }).eq("empresa_id", empresaId).select("empresa_id");
  if (error) return falha("Não foi possível salvar.");
  if (!data?.length) return falha("Salve antes a configuração do MDF-e (acima).");
  atualizarTelasDaEmpresa(empresaId);
  return sucesso(ativo ? `CIOT direto na ANTT ligado (${ambiente === "producao" ? "produção" : "ambiente de teste"}).` : "CIOT direto na ANTT desligado.");
}

/** Pergunta à ANTT a situação da transportadora no RNTRC, com o certificado da empresa. Consulta real: nada é simulado. */
export async function testarCiotAntt(empresaId: string): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.configurar");
  if (!ctx) return falha("Somente a equipe do escritório testa a conexão.");
  const con = await conexao(empresaId, false);
  if ("erro" in con) return falha(con.erro);
  const documento = ctx.acesso.documento.replace(/[^0-9A-Za-z]/g, "");
  try {
    const r = await chamarAntt(con.c, "ConsultarSituacaoTransportador", { CpfCnpjInteressado: documento, CpfCnpjTransportador: documento, RNTRCTransportador: rntrc9(con.rntrc) });
    if (!r.ok) return falha(`A ANTT respondeu: ${r.mensagens.join(" ") || r.codigos.join(", ") || "sem detalhes"}`);
    const d = r.dados as { RNTRCAtivo?: boolean; TipoTransportador?: string; EquiparadoTAC?: boolean; NomeRazaoSocialTransportador?: string };
    if (d.RNTRCAtivo === false) return falha("A ANTT respondeu, mas o RNTRC da empresa não está ativo.");
    if (d.EquiparadoTAC || d.TipoTransportador !== "ETC") {
      return falha(`A ANTT respondeu: ${d.NomeRazaoSocialTransportador ?? "transportadora"} é ${d.TipoTransportador ?? "?"}${d.EquiparadoTAC ? " equiparada a autônomo (até 3 veículos)" : ""}. Nesse caso o CIOT direto não é permitido: quem contrata gera por instituição de pagamento.`);
    }
    return sucesso(`A ANTT aceitou o certificado: ${d.NomeRazaoSocialTransportador ?? "transportadora"}, ETC com RNTRC ativo. Pode gerar CIOT direto para a frota própria.`);
  } catch (e) {
    return falha(texto(e));
  }
}

// -----------------------------------------------------------------------------
// Gerar, encerrar e cancelar
// -----------------------------------------------------------------------------

const numero = z.union([z.number(), z.string()]).transform((v) => Number(String(v).replace(/\./g, "").replace(",", "."))).pipe(z.number().finite());
const esquema = z.object({
  cte_id: z.string().regex(UUID, "Escolha o CT-e da viagem."),
  veiculo_id: z.string().regex(UUID, "Escolha o caminhão."),
  reboque_ids: z.array(z.string().regex(UUID)).max(4).default([]),
  eixos: z.record(z.string(), z.coerce.number().int()),
  inicio_viagem: z.string(),
  fim_viagem: z.string(),
  distancia_km: z.coerce.number().int("Distância em km, sem vírgula."),
  natureza: z.string(),
  tipo_carga: z.string(),
  cep_origem: z.string().optional(),
  cep_destino: z.string().optional(),
  pagamento_tipo: z.string(),
  banco: z.string().optional(),
  agencia: z.string().optional(),
  conta: z.string().optional(),
  chave_pix: z.string().optional(),
  parcelas: z.array(z.object({ vencimento: z.string(), valor: numero })).max(12).default([]),
  alto_desempenho: z.boolean().default(false),
  retorno_vazio: z.boolean().default(false),
});
export type PedidoCiot = z.input<typeof esquema>;

export async function gerarCiotAntt(empresaId: string, pedido: PedidoCiot): Promise<ResultadoAcao<{ ciot: string; aviso: string | null }>> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx) return falha("Sem permissão para gerar CIOT desta empresa.");
  const p = esquema.safeParse(pedido);
  if (!p.success) return falhaValidacao(p.error);
  const chave = envServidor.anttCiotChave();
  if (!chave) return falha("O CIOT direto na ANTT está desconectado no portal (falta a chave do gerador de identificador na hospedagem). Avise o escritório.");
  const con = await conexao(empresaId, true);
  if ("erro" in con) return falha(con.erro);

  const admin = criarClienteAdmin();
  const d = p.data;
  const [{ data: cte }, { data: veiculos }] = await Promise.all([
    admin.from("cte_emissoes").select("id, situacao, tomador_documento, valor_total, peso_kg, dados").eq("id", d.cte_id).eq("empresa_id", empresaId).maybeSingle(),
    admin.from("frota_veiculos").select("id, placa, tipo, terceiro, ativo").eq("empresa_id", empresaId).in("id", [d.veiculo_id, ...d.reboque_ids]),
  ]);
  if (!cte || cte.situacao !== "autorizada") return falha("Escolha um CT-e autorizado.");
  const dados = cte.dados as unknown as { destinatario?: { documento?: string }; inicio?: { codigoMunicipio?: string }; fim?: { codigoMunicipio?: string } } | null;
  const lista = [d.veiculo_id, ...d.reboque_ids].map((id) => (veiculos ?? []).find((v) => v.id === id));
  if (lista.some((v) => !v || !v.ativo)) return falha("Veículo não encontrado.");
  if (lista.some((v) => v!.terceiro)) {
    return falha("Caminhão ou carreta de terceiro: o CIOT direto na ANTT só vale para a frota própria. Com terceiro, o CIOT é gerado pela instituição de pagamento de frete; digite o número no campo CIOT.");
  }
  const documento = ctx.acesso.documento.replace(/[^0-9A-Za-z]/g, "");

  let corpo: Record<string, unknown>;
  let id: string;
  try {
    id = await obterIdentificadorCiot(documento, { chave });
    corpo = montarDeclaracaoCiot({
      idOperacao: id,
      contratado: { documento, rntrc: con.rntrc },
      contratante: { documento: cte.tomador_documento ?? "" },
      destinatario: { documento: dados?.destinatario?.documento ?? "" },
      valorFrete: Number(cte.valor_total),
      declaradoEm: new Date(),
      inicioViagem: d.inicio_viagem,
      fimViagem: d.fim_viagem,
      veiculos: lista.map((v, i) => ({ placa: v!.placa, automotor: i === 0, cavalo: v!.tipo === "cavalo", eixos: d.eixos[v!.id] })),
      origem: { codigoMunicipio: dados?.inicio?.codigoMunicipio, cep: d.cep_origem },
      destino: { codigoMunicipio: dados?.fim?.codigoMunicipio, cep: d.cep_destino },
      distanciaKm: d.distancia_km,
      carga: { natureza: d.natureza, pesoKg: Number(cte.peso_kg ?? 0), tipo: d.tipo_carga },
      pagamento: {
        tipo: d.pagamento_tipo,
        banco: d.banco,
        agencia: d.agencia,
        conta: d.conta,
        chavePix: d.chave_pix,
        creditado: documento,
        parcelas: d.parcelas.map((x, i) => ({ numero: i + 1, vencimento: x.vencimento, valor: x.valor })),
      },
      altoDesempenho: d.alto_desempenho,
      retornoVazio: d.retorno_vazio,
    });
  } catch (e) {
    return falha(texto(e));
  }

  const registro = {
    empresa_id: empresaId,
    ambiente: con.c.ambiente,
    id_operacao: id,
    placa: lista[0]!.placa,
    valor_frete: Number(cte.valor_total),
    inicio_viagem: d.inicio_viagem,
    fim_viagem: d.fim_viagem,
    enviado: corpo as never,
    criado_por: ctx.sessao.usuarioId,
  };
  try {
    const r = await chamarAntt(con.c, "DeclaracaoOperacaoTransporte", corpo);
    const j = r.dados as { CodigoIdentificacaoOperacao?: string; IdOperacaoTransporte?: string; CodigoVerificador?: string | number; AvisoTransportador?: string };
    if (!r.ok) {
      const motivo = r.mensagens.join(" ") || `Rejeição ${r.codigos.join(", ")}`;
      await admin.from("ciot_operacoes").insert({ ...registro, situacao: "rejeitado", resposta: r.dados as never, mensagem: motivo.slice(0, 1000) });
      return falha(`A ANTT não gerou o CIOT. ${motivo}`);
    }
    const ciot = ciotDoMdfe(String(j.CodigoIdentificacaoOperacao ?? j.IdOperacaoTransporte ?? id));
    await admin.from("ciot_operacoes").insert({
      ...registro,
      situacao: "gerado",
      ciot,
      verificador: j.CodigoVerificador == null ? null : String(j.CodigoVerificador),
      protocolo: r.protocolo,
      resposta: r.dados as never,
      mensagem: j.AvisoTransportador?.trim() || null,
    });
    atualizarTelasDaEmpresa(empresaId);
    const teste = con.c.ambiente === "homologacao" ? " (ambiente de TESTE da ANTT: este CIOT não vale para viagem real)" : "";
    return sucesso(`CIOT ${ciot} gerado na ANTT${teste}.`, { ciot, aviso: j.AvisoTransportador?.trim() || null });
  } catch (e) {
    return falha(`${texto(e)} Nada foi registrado na ANTT por este pedido, ou a resposta não chegou: antes de tentar de novo, confira em CIOT gerados.`);
  }
}

async function operacao(empresaId: string, id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await criarClienteAdmin().from("ciot_operacoes").select("id, ciot, verificador, situacao, ambiente, enviado").eq("id", id).eq("empresa_id", empresaId).maybeSingle();
  return data?.ciot && data.situacao === "gerado" ? data : null;
}

/** Encerra a operação na ANTT (viagem feita), com o peso da carga declarado. */
export async function encerrarCiotAntt(empresaId: string, id: string): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx) return falha("Sem permissão.");
  const op = await operacao(empresaId, id);
  if (!op) return falha("CIOT não encontrado ou já encerrado.");
  const con = await conexao(empresaId, true);
  if ("erro" in con) return falha(con.erro);
  if (con.c.ambiente !== op.ambiente) return falha("Este CIOT foi gerado no outro ambiente da ANTT (teste ou produção).");
  const peso = (op.enviado as { DadosCarga?: { PesoCarga?: number } } | null)?.DadosCarga?.PesoCarga;
  try {
    const r = await chamarAntt(con.c, "EncerramentoOperacaoTransporte", { CodigoIdentificacaoOperacao: `${op.ciot}${op.verificador ?? ""}`, PesoCarga: peso });
    if (!r.ok) return falha(`A ANTT não encerrou o CIOT. ${r.mensagens.join(" ")}`);
    await criarClienteAdmin().from("ciot_operacoes").update({ situacao: "encerrado", encerrado_em: new Date().toISOString() }).eq("id", op.id);
    atualizarTelasDaEmpresa(empresaId);
    return sucesso("CIOT encerrado na ANTT.");
  } catch (e) {
    return falha(texto(e));
  }
}

/** Cancela a operação na ANTT (até 24 horas depois do início da viagem). */
export async function cancelarCiotAntt(empresaId: string, id: string, motivo: string): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx) return falha("Sem permissão.");
  const m = motivo.trim();
  if (m.length < 10 || m.length > 500) return falha("Explique o motivo do cancelamento (de 10 a 500 letras).");
  const op = await operacao(empresaId, id);
  if (!op) return falha("CIOT não encontrado ou já encerrado.");
  const con = await conexao(empresaId, true);
  if ("erro" in con) return falha(con.erro);
  if (con.c.ambiente !== op.ambiente) return falha("Este CIOT foi gerado no outro ambiente da ANTT (teste ou produção).");
  try {
    const r = await chamarAntt(con.c, "CancelamentoOperacaoTransporte", { CodigoIdentificacaoOperacao: `${op.ciot}${op.verificador ?? ""}`, MotivoCancelamento: m });
    if (!r.ok) return falha(`A ANTT não cancelou o CIOT. ${r.mensagens.join(" ")}`);
    await criarClienteAdmin().from("ciot_operacoes").update({ situacao: "cancelado", cancelado_em: new Date().toISOString() }).eq("id", op.id);
    atualizarTelasDaEmpresa(empresaId);
    return sucesso("CIOT cancelado na ANTT.");
  } catch (e) {
    return falha(texto(e));
  }
}
