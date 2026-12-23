"use server";

import { z } from "zod";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { falha, falhaValidacao, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";
import { processarFilaDepois } from "@/lib/jobs/disparo";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { credencialDaEmpresa } from "@/lib/nfse-emissao/emitir";
import { envServidor } from "@/lib/env-servidor";
import { atualizarTelasDaEmpresa } from "@/lib/atualizar-telas";
import { montarMdfe } from "./mdfe";
import { AUTORIZADOR_MDFE, consultarNaoEncerrados, statusServicoMdfe } from "./sefaz";
import type { AmbienteMdfe, DadosMdfe } from "./tipos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// As telas da emissão são dinâmicas e os formulários atualizam a página depois
// de mostrar a mensagem: as ações não revalidam.

function texto(fd: FormData, nome: string) {
  return String(fd.get(nome) ?? "").trim();
}
const marcado = (fd: FormData, nome: string) => fd.get(nome) === "on" || fd.get(nome) === "true";
/** Número inteiro digitado ("9.500", "9500") ou vazio (null); "invalido" quando não é número. */
function inteiro(fd: FormData, nome: string): number | null | "invalido" {
  const t = texto(fd, nome).replace(/[.\s]/g, "").replace(/kg|m3|m³/gi, "");
  if (!t) return null;
  return /^\d{1,6}$/.test(t) ? Number(t) : "invalido";
}

/** O certificado da ANTT mostra o RNTRC com um zero na frente (9 números); o registro tem 8. */
const rntrc8 = (t: string) => {
  const d = t.replace(/\D/g, "");
  return d.length > 8 ? d.replace(/^0+/, "") : t;
};

/** Quem emite CT-e emite MDF-e; só a equipe configura. */
async function contexto(empresaId: string, permissao: "cte.emitir" | "cte.configurar") {
  if (!UUID.test(empresaId)) return null;
  const ctx = await obterContextoEmpresa(empresaId);
  return ctx.pode(permissao) ? ctx : null;
}

// -----------------------------------------------------------------------------
// Configuração do escritório
// -----------------------------------------------------------------------------

export async function salvarConfiguracaoMdfe(empresaId: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.configurar");
  if (!ctx) return falha("Somente a equipe do escritório configura a emissão de MDF-e.");
  const serie = texto(fd, "serie") || "1";
  if (!/^\d{1,3}$/.test(serie)) return falha("Série inválida.", { serie: ["Série de 0 a 999."] });
  const proximos = { proximo_numero_homologacao: texto(fd, "proximo_numero_homologacao") || "1", proximo_numero_producao: texto(fd, "proximo_numero_producao") || "1" };
  for (const [k, v] of Object.entries(proximos)) if (!/^\d{1,9}$/.test(v) || Number(v) < 1) return falha("Próximo número inválido.", { [k]: ["De 1 a 999.999.999."] });
  const { error } = await ctx.supabase.rpc("mdfe_configurar", {
    p_empresa_id: empresaId,
    p_dados: {
      ativa: marcado(fd, "ativa"),
      ambiente: texto(fd, "ambiente") || "homologacao",
      emitente_id: texto(fd, "emitente_id"),
      serie: Number(serie),
      proximo_numero_homologacao: Number(proximos.proximo_numero_homologacao),
      proximo_numero_producao: Number(proximos.proximo_numero_producao),
      rntrc: rntrc8(texto(fd, "rntrc")),
      seguradora_nome: texto(fd, "seguradora_nome"),
      seguradora_cnpj: texto(fd, "seguradora_cnpj"),
      apolice: texto(fd, "apolice"),
      recebimento_tipo: texto(fd, "recebimento_tipo"),
      recebimento_pix: texto(fd, "recebimento_pix"),
      recebimento_banco: texto(fd, "recebimento_banco"),
      recebimento_agencia: texto(fd, "recebimento_agencia"),
      recebimento_ipef_cnpj: texto(fd, "recebimento_ipef_cnpj"),
      autorizar_escritorio_xml: marcado(fd, "autorizar_escritorio_xml"),
      informacoes_padrao: texto(fd, "informacoes_padrao"),
      autorizacao_texto: texto(fd, "autorizacao_texto"),
    } as never,
  });
  if (error) {
    const m = mensagemErro(error);
    return falha(
      m,
      /autorizou o portal/.test(m)
        ? { autorizacao_texto: [m] }
        : /RNTRC/.test(m)
          ? { rntrc: [m] }
          : /seguradora|apólice/i.test(m)
            ? { seguradora_nome: [m] }
            : undefined,
    );
  }
  atualizarTelasDaEmpresa(empresaId);
  return sucesso("Configuração do MDF-e salva.");
}

/** Pergunta ao autorizador do MDF-e (SVRS) se o serviço está no ar, com o certificado da empresa. Consulta real: nada é simulado. */
export async function testarConexaoMdfe(empresaId: string): Promise<ResultadoAcao<{ cStat: string; xMotivo: string }>> {
  const ctx = await contexto(empresaId, "cte.configurar");
  if (!ctx) return falha("Somente a equipe do escritório testa a conexão.");
  if (envServidor.notasSemRede()) return falha("A conexão com a SEFAZ está desligada neste ambiente (demonstração).");
  const admin = criarClienteAdmin();
  const { data: cfg } = await admin.from("mdfe_config").select("ambiente").eq("empresa_id", empresaId).maybeSingle();
  const cred = await credencialDaEmpresa(admin, empresaId);
  if ("erro" in cred) return falha(cred.erro);
  try {
    const r = await statusServicoMdfe({ ambiente: (cfg?.ambiente ?? "homologacao") as AmbienteMdfe, credencial: cred.credencial });
    if (r.cStat === "107") return sucesso(`${AUTORIZADOR_MDFE.nome} respondeu: serviço em operação (o certificado foi aceito na conexão).`, r);
    return falha(`${AUTORIZADOR_MDFE.nome} respondeu ${r.cStat}: ${r.xMotivo}`);
  } catch (e) {
    return falha(e instanceof Error ? e.message : "Não foi possível falar com a SEFAZ.");
  }
}

// -----------------------------------------------------------------------------
// Cadastros: caminhões, carretas e motoristas
// -----------------------------------------------------------------------------

export async function salvarVeiculoMdfe(empresaId: string, id: string | null, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao<{ id: string }>> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx) return falha("Sem permissão para cadastrar veículos do MDF-e.");
  // Digitado na emissão: se a placa já existe, atualiza o mesmo veículo
  if (!id && marcado(fd, "reaproveitar")) {
    const placa = texto(fd, "placa").toUpperCase().replace(/[^0-9A-Z]/g, "");
    const { data: existente } = await ctx.supabase.from("frota_veiculos").select("id").eq("empresa_id", empresaId).eq("placa", placa).maybeSingle();
    if (existente) id = existente.id;
  }
  const numeros = { tara_kg: inteiro(fd, "tara_kg"), capacidade_kg: inteiro(fd, "capacidade_kg"), capacidade_m3: inteiro(fd, "capacidade_m3") };
  for (const [k, v] of Object.entries(numeros)) if (v === "invalido") return falha("Número inválido.", { [k]: ["Só números (sem vírgula)."] });
  if (numeros.capacidade_m3 != null && (numeros.capacidade_m3 as number) > 999) return falha("Capacidade em m³ até 999.", { capacidade_m3: ["Até 999 m³."] });
  const { data: salvo, error } = await ctx.supabase.rpc("mdfe_veiculo_salvar", {
    p_empresa_id: empresaId,
    p_id: id && UUID.test(id) ? id : (null as never),
    p_dados: {
      placa: texto(fd, "placa"),
      descricao: texto(fd, "descricao"),
      tipo: texto(fd, "tipo"),
      renavam: texto(fd, "renavam"),
      ...numeros,
      tipo_rodado: texto(fd, "tipo_rodado"),
      tipo_carroceria: texto(fd, "tipo_carroceria"),
      uf_licenciamento: texto(fd, "uf_licenciamento"),
      ativo: !marcado(fd, "inativo"),
      terceiro: marcado(fd, "terceiro"),
      prop_documento: texto(fd, "prop_documento"),
      prop_nome: texto(fd, "prop_nome"),
      prop_rntrc: texto(fd, "prop_rntrc"),
      prop_ie: texto(fd, "prop_ie"),
      prop_uf: texto(fd, "prop_uf"),
      prop_tipo: texto(fd, "prop_tipo"),
    } as never,
  });
  if (error) {
    const m = mensagemErro(error);
    return falha(
      m,
      /Placa|placa/.test(m)
        ? { placa: [m] }
        : /RENAVAM/.test(m)
          ? { renavam: [m] }
          : /Dono do veículo/.test(m)
            ? { [/RNTRC/.test(m) ? "prop_rntrc" : /nome/.test(m) ? "prop_nome" : /UF/.test(m) ? "prop_uf" : /inscrição/.test(m) ? "prop_ie" : "prop_documento"]: [m] }
            : undefined,
    );
  }
  atualizarTelasDaEmpresa(empresaId);
  return sucesso(id ? "Veículo atualizado." : "Veículo cadastrado.", { id: salvo as unknown as string });
}

export async function salvarMotorista(empresaId: string, id: string | null, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao<{ id: string }>> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx) return falha("Sem permissão para cadastrar motoristas.");
  // Digitado na emissão: se o CPF já existe, atualiza o mesmo motorista
  if (!id && marcado(fd, "reaproveitar")) {
    const { data: existente } = await ctx.supabase.from("frota_motoristas").select("id").eq("empresa_id", empresaId).eq("cpf", texto(fd, "cpf").replace(/\D/g, "")).maybeSingle();
    if (existente) id = existente.id;
  }
  const { data: salvo, error } = await ctx.supabase.rpc("frota_motorista_salvar", {
    p_empresa_id: empresaId,
    p_id: id && UUID.test(id) ? id : (null as never),
    p_dados: { nome: texto(fd, "nome"), cpf: texto(fd, "cpf"), telefone: texto(fd, "telefone"), ativo: !marcado(fd, "inativo") } as never,
  });
  if (error) {
    const m = mensagemErro(error);
    return falha(m, /CPF/.test(m) ? { cpf: [m] } : /nome/i.test(m) ? { nome: [m] } : /Telefone/.test(m) ? { telefone: [m] } : undefined);
  }
  atualizarTelasDaEmpresa(empresaId);
  return sucesso(id ? "Motorista atualizado." : "Motorista cadastrado.", { id: salvo as unknown as string });
}

// -----------------------------------------------------------------------------
// Prévia e emissão
// -----------------------------------------------------------------------------

const esquemaPedido = z.object({
  cte_ids: z.array(z.string().regex(UUID)).min(1, "Escolha ao menos um CT-e.").max(500),
  veiculo_id: z.string().regex(UUID, "Escolha o caminhão."),
  reboque_ids: z.array(z.string().regex(UUID)).max(3, "No máximo 3 carretas.").default([]),
  motorista_ids: z.array(z.string().regex(UUID)).min(1, "Escolha o motorista.").max(10),
  percurso: z.array(z.string().regex(/^[A-Z]{2}$/)).max(25).default([]),
  carga: z.object({
    tipo: z.string().regex(/^(0[1-9]|1[0-2])$/, "Escolha o tipo de carga."),
    produto: z.string().trim().max(120).optional(),
    ncm: z.string().trim().max(10).optional(),
  }),
  averbacoes: z.array(z.string().trim().min(1).max(40)).max(500).default([]),
  pagamento: z.object({ forma: z.enum(["vista", "prazo"]), vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")) }).optional(),
  cep_carregamento: z.string().max(9).optional(),
  cep_descarga: z.string().max(9).optional(),
  valor_carga: z.string().regex(/^\d+(\.\d{1,2})?$/, "Valor da carga inválido.").optional().or(z.literal("")),
  inicio_viagem: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional().or(z.literal("")),
  observacoes: z.string().max(2000).optional(),
  /** CIOT da viagem (obrigatório: NT MDF-e 2026.001); o banco confere código e CPF/CNPJ */
  ciot: z.array(z.object({ codigo: z.string().trim().max(20), documento: z.string().trim().max(20) })).max(50).default([]),
  /** Vale-pedágio obrigatório, quando houver */
  vale_pedagio: z
    .object({
      categoria: z.string().max(2),
      dispositivos: z
        .array(
          z.object({
            fornecedor_cnpj: z.string().trim().max(20),
            pagador_documento: z.string().trim().max(20).optional(),
            idvpo: z.string().trim().max(25).optional(),
            valor: z.string().regex(/^\d+(\.\d{1,2})?$/, "Valor do vale-pedágio inválido.").or(z.literal("")),
            tipo: z.enum(["01", "04", ""]).optional(),
          }),
        )
        .max(20),
    })
    .optional(),
});
export type PedidoMdfe = z.input<typeof esquemaPedido>;

export interface PreviaMdfe {
  dados: DadosMdfe;
  lotacao: boolean;
}

/**
 * Confere o MDF-e antes de emitir: os dados montados pelo banco (CT-e,
 * veículos, motoristas, seguro, percurso) e a mesma montagem do XML da
 * emissão. Funciona antes de ligar a emissão (modo de conferência).
 */
export async function previaMdfe(empresaId: string, pedido: PedidoMdfe, corrigir?: string | null): Promise<ResultadoAcao<PreviaMdfe>> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx) return falha("Sem permissão para emitir MDF-e desta empresa.");
  const p = esquemaPedido.safeParse(pedido);
  if (!p.success) return falhaValidacao(p.error);
  const { data, error } = await ctx.supabase.rpc("mdfe_previa", {
    p_empresa_id: empresaId,
    p_dados: { ...p.data, ...(corrigir && UUID.test(corrigir) ? { corrigir_id: corrigir } : {}) } as never,
  });
  if (error) return falha(mensagemErro(error));
  const { _resumo: _r, ...dados } = data as unknown as DadosMdfe & { _resumo: unknown };
  void _r;
  try {
    // Mesma montagem da emissão (com número e código de teste): pega o que a SEFAZ recusaria
    montarMdfe({ ...dados, ambiente: "homologacao", emitidoEm: new Date(), serie: 1, numero: 1, codigoNumerico: "10000000" });
  } catch (e) {
    return falha(e instanceof Error ? e.message : "Não foi possível montar o MDF-e.");
  }
  return sucesso(undefined, { dados, lotacao: dados.totais.qtdCte === 1 });
}

/** Emite (ou corrige e envia de novo, com o mesmo número, o MDF-e rejeitado `corrigir`). */
export async function emitirManifesto(empresaId: string, pedido: PedidoMdfe, corrigir?: string | null): Promise<ResultadoAcao<{ id?: string }>> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx) return falha("Sem permissão para emitir MDF-e desta empresa.");
  const p = esquemaPedido.safeParse(pedido);
  if (!p.success) return falhaValidacao(p.error);
  const { data, error } = await ctx.supabase.rpc("mdfe_emitir", {
    p_empresa_id: empresaId,
    p_dados: p.data as never,
    p_id: corrigir && UUID.test(corrigir) ? corrigir : (null as never),
  });
  if (error) return falha(mensagemErro(error));
  processarFilaDepois({ tipos: ["emitir_mdfe"], limite: 5 });
  const r = data as { id: string; numero: number };
  atualizarTelasDaEmpresa(empresaId);
  return sucesso(`MDF-e nº ${r.numero} enviado à SEFAZ.`, { id: r.id });
}

export async function tentarDeNovoMdfe(empresaId: string, id: string): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx || !UUID.test(id)) return falha("Sem permissão.");
  const { error } = await ctx.supabase.rpc("mdfe_tentar_de_novo", { p_id: id });
  if (error) return falha(mensagemErro(error));
  processarFilaDepois({ tipos: ["emitir_mdfe"], limite: 5 });
  atualizarTelasDaEmpresa(empresaId);
  return sucesso("Consultando a SEFAZ de novo.");
}

export async function descartarMdfe(empresaId: string, id: string): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx || !UUID.test(id)) return falha("Sem permissão.");
  const { error } = await ctx.supabase.rpc("mdfe_descartar", { p_id: id });
  if (error) return falha(mensagemErro(error));
  atualizarTelasDaEmpresa(empresaId);
  return sucesso("MDF-e descartado. O número fica sem uso.");
}

// -----------------------------------------------------------------------------
// Eventos
// -----------------------------------------------------------------------------

export async function encerrarMdfe(empresaId: string, id: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx || !UUID.test(id)) return falha("Sem permissão.");
  const data = texto(fd, "data");
  if (data && !/^\d{4}-\d{2}-\d{2}$/.test(data)) return falha("Data inválida.", { data: ["Data inválida."] });
  const { error } = await ctx.supabase.rpc("mdfe_encerrar", { p_id: id, p_dados: { municipio_ibge: texto(fd, "municipio_ibge"), data } as never });
  if (error) return falha(mensagemErro(error));
  processarFilaDepois({ tipos: ["evento_mdfe"], limite: 5 });
  atualizarTelasDaEmpresa(empresaId);
  return sucesso("Pedido de encerramento enviado à SEFAZ.");
}

export async function cancelarMdfe(empresaId: string, id: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx || !UUID.test(id)) return falha("Sem permissão.");
  const just = texto(fd, "justificativa");
  if (just.length < 15) return falha("Explique o motivo (ao menos 15 caracteres).", { justificativa: ["Ao menos 15 caracteres."] });
  const { error } = await ctx.supabase.rpc("mdfe_cancelar", { p_id: id, p_justificativa: just });
  if (error) return falha(mensagemErro(error));
  processarFilaDepois({ tipos: ["evento_mdfe"], limite: 5 });
  atualizarTelasDaEmpresa(empresaId);
  return sucesso("Pedido de cancelamento enviado à SEFAZ.");
}

export async function incluirMotoristaMdfe(empresaId: string, id: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.emitir");
  const motorista = texto(fd, "motorista_id");
  if (!ctx || !UUID.test(id)) return falha("Sem permissão.");
  if (!UUID.test(motorista)) return falha("Escolha o motorista.", { motorista_id: ["Escolha o motorista."] });
  const { error } = await ctx.supabase.rpc("mdfe_incluir_condutor", { p_id: id, p_motorista_id: motorista });
  if (error) return falha(mensagemErro(error));
  processarFilaDepois({ tipos: ["evento_mdfe"], limite: 5 });
  atualizarTelasDaEmpresa(empresaId);
  return sucesso("Inclusão do motorista enviada à SEFAZ.");
}

export interface MdfeAberto {
  chave: string;
  protocolo: string;
  /** MDF-e emitido pelo portal (para encerrar por aqui) */
  id: string | null;
  numero: number | null;
  placa: string | null;
}

/** Consulta na SEFAZ os MDF-e autorizados e ainda não encerrados da empresa (inclusive os emitidos fora do portal). Consulta real. */
export async function consultarAbertosNaSefaz(empresaId: string): Promise<ResultadoAcao<{ lista: MdfeAberto[] }>> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx) return falha("Sem permissão.");
  if (envServidor.notasSemRede()) return falha("A consulta à SEFAZ está desligada neste ambiente (demonstração).");
  const admin = criarClienteAdmin();
  const [{ data: cfg }, { data: emp }] = await Promise.all([
    admin.from("mdfe_config").select("ambiente").eq("empresa_id", empresaId).maybeSingle(),
    admin.from("empresas").select("documento").eq("id", empresaId).maybeSingle(),
  ]);
  if (!cfg || !emp) return falha("A emissão de MDF-e desta empresa ainda não foi configurada pelo escritório.");
  const cred = await credencialDaEmpresa(admin, empresaId);
  if ("erro" in cred) return falha(cred.erro);
  try {
    const r = await consultarNaoEncerrados({ ambiente: cfg.ambiente as AmbienteMdfe, credencial: cred.credencial }, emp.documento);
    if (r.cStat !== "111" && r.cStat !== "112") return falha(`A SEFAZ respondeu ${r.cStat}: ${r.xMotivo}`);
    const chaves = r.lista.map((x) => x.chave);
    const { data: nossos } = chaves.length
      ? await ctx.supabase.from("mdfe_emissoes").select("id, chave, numero, placa").eq("empresa_id", empresaId).in("chave", chaves)
      : { data: [] as { id: string; chave: string | null; numero: number; placa: string }[] };
    const lista = r.lista.map((x) => {
      const n = (nossos ?? []).find((m) => m.chave === x.chave);
      return { ...x, id: n?.id ?? null, numero: n ? Number(n.numero) : null, placa: n?.placa ?? null };
    });
    return sucesso(lista.length ? `${lista.length} MDF-e sem encerramento na SEFAZ.` : "Nenhum MDF-e em aberto na SEFAZ.", { lista });
  } catch (e) {
    return falha(e instanceof Error ? e.message : "Não foi possível consultar a SEFAZ.");
  }
}
