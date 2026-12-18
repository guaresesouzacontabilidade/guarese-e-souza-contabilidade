import "server-only";
import type { ClienteAdmin } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import type { Job } from "@/lib/jobs/executor";
import { envServidor } from "@/lib/env-servidor";
import { ErroConexao } from "@/lib/notas-automaticas/transporte";
import { credencialDaEmpresa } from "@/lib/nfse-emissao/emitir";
import { mdfeAssinado } from "./mdfe";
import { TIPO_EVENTO_MDFE, eventoCancelamentoMdfe, eventoEncerramentoMdfe, eventoInclusaoCondutorMdfe } from "./eventos";
import {
  EVENTO_MDFE_ACEITO,
  MDFE_AUTORIZADO,
  MDFE_DUPLICIDADE,
  MDFE_NAO_ENCERRADO,
  consultarMdfe,
  enviarEventoMdfe,
  enviarMdfe,
  eventoMdfeRegistrado,
  mdfeCitadoNaRejeicao,
  montarMdfeProc,
  montarProcEventoMdfe,
  type ConexaoSefazMdfe,
  type ProtocoloMdfe,
} from "./sefaz";
import type { AmbienteMdfe, DadosMdfe, EntradaMdfe } from "./tipos";

/**
 * Tarefas da fila que falam com o autorizador do MDF-e (SVRS):
 *  - emitir_mdfe: monta e assina o MDF-e, envia na recepção síncrona e guarda
 *    o MDF-e autorizado (mdfeProc) ou o motivo da rejeição. Se uma tentativa
 *    anterior ficou sem resposta, consulta antes a chave, para nunca emitir
 *    duas vezes; o MDF-e reenviado é exatamente o mesmo (mesma chave e data).
 *    Quando a SEFAZ recusa porque há MDF-e não encerrado da mesma placa, a
 *    mensagem guarda a chave que bloqueia, para o usuário encerrar aquele.
 *  - evento_mdfe: encerramento (110112), cancelamento (110111) e inclusão de
 *    motorista (110114).
 */

type Emissao = Database["public"]["Tables"]["mdfe_emissoes"]["Row"];
type Evento = Database["public"]["Tables"]["mdfe_eventos"]["Row"];
export interface OpcoesTeste {
  base?: string;
  ca?: string[];
}

const PORTAL = "PORTAL";

function mensagem(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

/** Dados do MDF-e (montados pelo banco no pedido) + número, série, código e data de emissão. */
export function entradaDaEmissaoMdfe(e: Pick<Emissao, "dados" | "ambiente" | "serie" | "numero" | "codigo_numerico">, emitidoEm: Date): EntradaMdfe {
  return {
    ...(e.dados as unknown as DadosMdfe),
    ambiente: e.ambiente as AmbienteMdfe,
    emitidoEm,
    serie: e.serie,
    numero: Number(e.numero),
    codigoNumerico: e.codigo_numerico,
  };
}

async function registrar(admin: ClienteAdmin, id: string, dados: Partial<Emissao>) {
  const { error } = await admin.from("mdfe_emissoes").update(dados as never).eq("id", id);
  if (error) throw new Error(`Falha ao gravar o MDF-e: ${error.message}`);
}

async function avisar(admin: ClienteAdmin, id: string) {
  await admin.rpc("mdfe_avisar", { p_id: id });
}

const ultimaTentativa = (job: Job) => job.tentativas >= (job.max_tentativas ?? 5);

async function concluirAutorizado(admin: ClienteAdmin, e: Emissao, xmlAssinado: string, p: ProtocoloMdfe) {
  await registrar(admin, e.id, {
    situacao: "autorizada",
    protocolo: p.protocolo,
    autorizada_em: p.recebidaEm ? new Date(p.recebidaEm).toISOString() : new Date().toISOString(),
    xml_autorizado: montarMdfeProc(xmlAssinado, p.xml!),
    mensagens: null,
  });
  await avisar(admin, e.id);
  return { situacao: "autorizada", chave: p.chave };
}

export async function emitirMdfe(admin: ClienteAdmin, job: Job, teste: OpcoesTeste = {}) {
  const id = (job.payload as { emissao_id?: string } | null)?.emissao_id;
  if (!id) return { ignorado: "tarefa sem MDF-e" };
  const { data: e } = await admin.from("mdfe_emissoes").select("*").eq("id", id).maybeSingle();
  if (!e) return { ignorado: "MDF-e não encontrado" };
  if (!["na_fila", "enviando", "falha", "aguardando"].includes(e.situacao)) return { ignorado: `MDF-e ${e.situacao}` };

  const falhaDefinitiva = async (descricao: string, codigo = PORTAL) => {
    await registrar(admin, id, { situacao: "falha", mensagens: [{ codigo, descricao }] as never });
    await avisar(admin, id);
    return { situacao: "falha", motivo: descricao };
  };
  const rejeitar = async (codigo: string, descricao: string) => {
    const bloqueio = MDFE_NAO_ENCERRADO.has(codigo) ? mdfeCitadoNaRejeicao(descricao) : null;
    await registrar(admin, id, { situacao: "rejeitada", mensagens: [{ codigo, descricao, ...(bloqueio ? { bloqueio } : {}) }] as never });
    await avisar(admin, id);
    return { situacao: "rejeitada", motivo: `${codigo}: ${descricao}` };
  };
  if (!teste.base && envServidor.notasSemRede()) {
    return falhaDefinitiva("Emissão desligada neste ambiente (demonstração ou teste): nada foi enviado à SEFAZ.");
  }
  const cred = await credencialDaEmpresa(admin, e.empresa_id);
  if ("erro" in cred) return falhaDefinitiva(cred.erro);
  const chaves = { chavePem: cred.credencial.chave, certificadoPem: cred.credencial.certificados[0] };

  // O MDF-e já montado numa tentativa anterior é reenviado igual (mesma chave e data de emissão)
  let xml = e.xml_assinado;
  let chave = e.chave;
  let emitidoEm = e.emitida_em ? new Date(e.emitida_em) : null;
  if (!xml || !chave || !emitidoEm) {
    emitidoEm = new Date(Date.now() - 30_000);
    try {
      const m = mdfeAssinado(entradaDaEmissaoMdfe(e, emitidoEm), chaves);
      xml = m.xml;
      chave = m.chave;
      await registrar(admin, id, { chave, emitida_em: emitidoEm.toISOString(), xml_assinado: xml });
    } catch (err) {
      return rejeitar(PORTAL, mensagem(err));
    }
  }
  const conexao: ConexaoSefazMdfe = { ambiente: e.ambiente as AmbienteMdfe, credencial: cred.credencial, base: teste.base, ca: teste.ca };
  const atualizada: Emissao = { ...e, chave, xml_assinado: xml, emitida_em: emitidoEm.toISOString() };

  const tratarProtocolo = async (p: ProtocoloMdfe) => {
    if (MDFE_AUTORIZADO.has(p.cStat)) return concluirAutorizado(admin, atualizada, xml!, p);
    if (MDFE_DUPLICIDADE.has(p.cStat)) {
      // A resposta de uma tentativa anterior pode ter se perdido: o MDF-e pode já estar autorizado
      const s = await consultarMdfe(conexao, chave!);
      if (s.protocolo && MDFE_AUTORIZADO.has(s.protocolo.cStat)) return concluirAutorizado(admin, atualizada, xml!, s.protocolo);
    }
    return rejeitar(p.cStat, p.xMotivo);
  };

  await registrar(admin, id, { situacao: "enviando", tentativas: e.tentativas + 1, ultimo_envio_em: new Date().toISOString() });
  try {
    // Tentativa anterior sem resposta: consulta a chave antes de enviar de novo
    if (e.tentativas > 0) {
      const s = await consultarMdfe(conexao, chave);
      if (s.protocolo && MDFE_AUTORIZADO.has(s.protocolo.cStat)) return tratarProtocolo(s.protocolo);
    }
    const r = await enviarMdfe(conexao, xml, chave);
    if (r.tipo === "protocolo") return tratarProtocolo(r.protocolo);
    return rejeitar(r.cStat, r.xMotivo);
  } catch (err) {
    const erro = { codigo: err instanceof ErroConexao ? err.codigo : PORTAL, descricao: mensagem(err) };
    await registrar(admin, id, { situacao: "falha", mensagens: [erro] as never });
    // Certificado recusado não melhora tentando de novo
    if ((err instanceof ErroConexao && err.codigo === "certificado") || ultimaTentativa(job)) {
      await avisar(admin, id);
      return { situacao: "falha", motivo: erro.descricao };
    }
    throw err;
  }
}

export async function eventoMdfe(admin: ClienteAdmin, job: Job, teste: OpcoesTeste = {}) {
  const id = (job.payload as { evento_id?: string } | null)?.evento_id;
  if (!id) return { ignorado: "tarefa sem evento" };
  const { data: ev } = await admin.from("mdfe_eventos").select("*").eq("id", id).maybeSingle();
  if (!ev || !["na_fila", "enviando", "falha"].includes(ev.situacao)) return { ignorado: "nada a enviar" };
  const { data: e } = await admin.from("mdfe_emissoes").select("*").eq("id", ev.emissao_id).maybeSingle();
  if (!e || !e.chave || !e.protocolo) return { ignorado: "MDF-e sem autorização" };
  const tipo = ev.tipo as keyof typeof TIPO_EVENTO_MDFE;
  const tpEvento = TIPO_EVENTO_MDFE[tipo];
  const mudaSituacao = tipo === "encerramento" || tipo === "cancelamento";

  const registrarEvento = async (dados: Partial<Evento>) => {
    const { error } = await admin.from("mdfe_eventos").update(dados as never).eq("id", id);
    if (error) throw new Error(`Falha ao gravar o evento: ${error.message}`);
  };
  const recusar = async (codigo: string, descricao: string) => {
    await registrarEvento({ situacao: "rejeitado", mensagens: [{ codigo, descricao }] as never });
    if (mudaSituacao) {
      await registrar(admin, e.id, { situacao: "autorizada", mensagens: [{ codigo, descricao }] as never });
      await avisar(admin, e.id);
    }
    return { situacao: "evento_rejeitado", motivo: `${codigo}: ${descricao}` };
  };
  if (!teste.base && envServidor.notasSemRede()) return recusar(PORTAL, "Envio desligado neste ambiente (demonstração ou teste): nada foi enviado à SEFAZ.");
  const cred = await credencialDaEmpresa(admin, e.empresa_id);
  if ("erro" in cred) return recusar(PORTAL, cred.erro);
  const dados = e.dados as unknown as DadosMdfe;
  const chaves = { chavePem: cred.credencial.chave, certificadoPem: cred.credencial.certificados[0] };
  const extra = (ev.dados ?? {}) as { data?: string; uf?: string; codigoMunicipio?: string; nome?: string; cpf?: string };
  let evento: { xml: string };
  try {
    const comum = { ambiente: e.ambiente as AmbienteMdfe, uf: dados.emitente.endereco.uf, chave: e.chave, documento: dados.emitente.documento, quando: new Date(Date.now() - 30_000) };
    evento =
      tipo === "encerramento"
        ? eventoEncerramentoMdfe({ ...comum, protocolo: e.protocolo, data: extra.data ?? "", ufEncerramento: extra.uf ?? "", codigoMunicipio: extra.codigoMunicipio ?? "" }, chaves)
        : tipo === "cancelamento"
          ? eventoCancelamentoMdfe({ ...comum, protocolo: e.protocolo, justificativa: ev.texto }, chaves)
          : eventoInclusaoCondutorMdfe({ ...comum, sequencia: ev.sequencia, nome: extra.nome ?? "", cpf: extra.cpf ?? "" }, chaves);
  } catch (err) {
    return recusar(PORTAL, mensagem(err));
  }

  const concluir = async (proc: string | null, protocolo: string | null, registradoEm: string | null) => {
    await registrarEvento({
      situacao: "registrado",
      protocolo,
      registrado_em: registradoEm ? new Date(registradoEm).toISOString() : new Date().toISOString(),
      xml: proc,
      mensagens: null,
    });
    if (tipo === "encerramento") await registrar(admin, e.id, { situacao: "encerrada", encerrada_em: new Date().toISOString(), mensagens: null });
    if (tipo === "cancelamento") await registrar(admin, e.id, { situacao: "cancelada", cancelada_em: new Date().toISOString(), mensagens: null });
    if (mudaSituacao) await avisar(admin, e.id);
    return { situacao: "registrado", tipo };
  };

  await registrarEvento({ situacao: "enviando", tentativas: ev.tentativas + 1 });
  try {
    const conexao: ConexaoSefazMdfe = { ambiente: e.ambiente as AmbienteMdfe, credencial: cred.credencial, base: teste.base, ca: teste.ca };
    const r = await enviarEventoMdfe(conexao, evento.xml);
    if (EVENTO_MDFE_ACEITO.has(r.cStat)) return concluir(r.xml ? montarProcEventoMdfe(evento.xml, r.xml) : null, r.protocolo, r.registradoEm);
    // Recusado: se o mesmo evento já estava registrado (resposta anterior perdida), a consulta do MDF-e mostra
    const s = await consultarMdfe(conexao, e.chave);
    const ja = eventoMdfeRegistrado(s.eventos, tpEvento, tipo === "inclusao_condutor" ? ev.sequencia : 1);
    if (ja) return concluir(ja.proc, ja.retorno.protocolo, ja.retorno.registradoEm);
    // Já encerrado (por outro meio, ou pelo fisco) ou já cancelado na SEFAZ: o portal acompanha
    if (tipo === "encerramento" && s.cStat === "132") return concluir(null, null, null);
    if (tipo === "cancelamento" && s.cStat === "101") return concluir(null, null, null);
    return recusar(r.cStat, r.xMotivo);
  } catch (err) {
    if (ultimaTentativa(job) || (err instanceof ErroConexao && err.codigo === "certificado")) {
      return recusar(err instanceof ErroConexao ? err.codigo : PORTAL, mensagem(err));
    }
    await registrarEvento({ situacao: "falha", mensagens: [{ codigo: err instanceof ErroConexao ? err.codigo : PORTAL, descricao: mensagem(err) }] as never });
    throw err;
  }
}
