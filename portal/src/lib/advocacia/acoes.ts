"use server";

import { revalidatePath } from "next/cache";
import { falha, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";
import { lerValorBR } from "@/lib/dinheiro";
import type { Json } from "@/lib/supabase/database.types";
import { obterContextoAdv } from "./contexto";
import { carregarDadosPreenchimento } from "./dados";
import { pendencias } from "./formato";
import { modeloPronto } from "./modelos";
import { preencher, temCampos, type AdvogadoDoc } from "./preencher";
import { CATEGORIAS_DOCUMENTO, cnjValido } from "./rotulos";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { credencialDataJud, sincronizarProcesso } from "./datajud";
import { BUCKET_TIMBRES, prepararTimbre } from "./timbre";
import { TIMBRE_MAX_ENVIO, conferirMargens } from "./timbre-regras";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function texto(fd: FormData, nome: string, max = 1000) {
  return String(fd.get(nome) ?? "")
    .trim()
    .slice(0, max);
}

function idValido(id: string | null | undefined): id is string {
  return typeof id === "string" && UUID.test(id);
}

function revalidar(empresaId: string) {
  revalidatePath(`/e/${empresaId}/advocacia`, "layout");
}

/** Contexto com a advocacia ligada (o banco confere de novo o advogado e o sigilo). */
async function contexto(empresaId: string) {
  if (!UUID.test(empresaId)) throw new Error("Empresa inválida.");
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advocaciaAtiva) throw new Error("A gestão do escritório de advocacia não está ligada para esta empresa.");
  return ctx;
}

async function executar<T>(fn: () => Promise<ResultadoAcao<T>>): Promise<ResultadoAcao<T>> {
  try {
    return await fn();
  } catch (e) {
    return falha(mensagemErro(e));
  }
}

// -----------------------------------------------------------------------------
// Configurações e advogados (quem gerencia a empresa)
// -----------------------------------------------------------------------------

export async function salvarConfiguracao(empresaId: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    const dados = {
      nome_escritorio: texto(fd, "nome_escritorio", 200),
      registro_oab: texto(fd, "registro_oab", 60),
      endereco: texto(fd, "endereco", 300),
      cidade_documentos: texto(fd, "cidade_documentos", 100),
      telefone: texto(fd, "telefone", 20),
      email: texto(fd, "email", 200),
    };
    const { error } = await ctx.supabase.rpc("adv_configurar", { p_empresa_id: empresaId, p_dados: dados as Json });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso("Dados do escritório salvos.");
  });
}

// Papel timbrado próprio (quem gerencia a empresa)

/** Recebe o papel timbrado (PDF ou imagem A4), guarda a folha A4 no armazenamento privado e passa a usar nos documentos. */
export async function enviarTimbre(empresaId: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!ctx.gerente) return falha("Só quem gerencia a empresa troca o papel timbrado.");
    const arquivo = fd.get("timbre");
    if (!(arquivo instanceof File) || arquivo.size === 0) return falha("Escolha o arquivo.", { timbre: ["Escolha o PDF ou a imagem do papel timbrado."] });
    if (arquivo.size > TIMBRE_MAX_ENVIO) return falha("Arquivo grande demais.", { timbre: ["O arquivo deve ter até 1,9 MB."] });
    const r = await prepararTimbre(new Uint8Array(await arquivo.arrayBuffer()));
    if (!r.ok) return falha(r.erro, { timbre: [r.erro] });
    const { data: anterior } = await ctx.supabase.from("adv_config").select("timbre_path").eq("empresa_id", empresaId).maybeSingle();
    const caminho = `${empresaId}/timbre-${Date.now()}.jpg`;
    const { error: e1 } = await ctx.supabase.storage.from(BUCKET_TIMBRES).upload(caminho, r.imagem, { contentType: "image/jpeg", upsert: false });
    if (e1) return falha(`Não foi possível enviar o papel timbrado: ${e1.message}`);
    const { error } = await ctx.supabase.rpc("adv_timbre_definir", { p_empresa_id: empresaId, p_dados: { timbre_path: caminho, timbre_origem: r.origem } as Json });
    if (error) {
      await ctx.supabase.storage.from(BUCKET_TIMBRES).remove([caminho]);
      return falha(mensagemErro(error));
    }
    if (anterior?.timbre_path && anterior.timbre_path !== caminho) await ctx.supabase.storage.from(BUCKET_TIMBRES).remove([anterior.timbre_path]);
    revalidar(empresaId);
    return sucesso("Papel timbrado enviado. Confira as margens e veja o exemplo em PDF.");
  });
}

function lerMm(fd: FormData, nome: string) {
  const v = String(fd.get(nome) ?? "").trim().replace(",", ".");
  return v ? Number(v) : NaN;
}

/** Margens do texto no papel timbrado, em centímetros na tela (guardadas em milímetros). */
export async function salvarMargensTimbre(empresaId: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!ctx.gerente) return falha("Só quem gerencia a empresa ajusta o papel timbrado.");
    const margens = { sup: lerMm(fd, "margem_sup") * 10, inf: lerMm(fd, "margem_inf") * 10, esq: lerMm(fd, "margem_esq") * 10, dir: lerMm(fd, "margem_dir") * 10 };
    const erro = conferirMargens(margens);
    if (erro) return falha(erro);
    const arred = (v: number) => String(Math.round(v * 10) / 10);
    const { error } = await ctx.supabase.rpc("adv_timbre_definir", {
      p_empresa_id: empresaId,
      p_dados: { margem_sup: arred(margens.sup), margem_inf: arred(margens.inf), margem_esq: arred(margens.esq), margem_dir: arred(margens.dir) } as Json,
    });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso("Margens salvas. Os próximos PDFs e arquivos do Word já saem assim.");
  });
}

/** Volta ao timbre padrão (logo, nome e endereço) e apaga o arquivo enviado. */
export async function removerTimbre(empresaId: string): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!ctx.gerente) return falha("Só quem gerencia a empresa troca o papel timbrado.");
    const { data: anterior } = await ctx.supabase.from("adv_config").select("timbre_path").eq("empresa_id", empresaId).maybeSingle();
    const { error } = await ctx.supabase.rpc("adv_timbre_definir", { p_empresa_id: empresaId, p_dados: { timbre_path: "" } as Json });
    if (error) return falha(mensagemErro(error));
    if (anterior?.timbre_path) await ctx.supabase.storage.from(BUCKET_TIMBRES).remove([anterior.timbre_path]);
    revalidar(empresaId);
    return sucesso("Papel timbrado removido. Os documentos voltam a sair com o timbre padrão.");
  });
}

// Consulta ao tribunal (DataJud, API pública do CNJ)

/** Conferência diária dos processos ativos no tribunal (quem gerencia a empresa). */
export async function salvarConferenciaDataJud(empresaId: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!ctx.gerente) return falha("Só quem gerencia a empresa muda esta configuração.");
    const automatico = fd.get("datajud_automatico") === "on";
    const { error } = await ctx.supabase.rpc("adv_datajud_configurar", { p_empresa_id: empresaId, p_automatico: automatico });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso(automatico ? "Conferência diária ligada." : "Conferência diária desligada. Ainda dá para buscar cada processo pelo botão.");
  });
}

/**
 * Busca o processo no DataJud agora. O advogado precisa enxergar o processo
 * (a leitura abaixo segue o sigilo); a chave é aberta só no servidor e vai
 * ao CNJ apenas o número do processo.
 */
export async function buscarNoTribunal(empresaId: string, processoId: string): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!ctx.advogado) return falha("Só os advogados do escritório consultam os processos.");
    if (!idValido(processoId)) return falha("Processo inválido.");
    const { data: p } = await ctx.supabase.from("adv_processos").select("id, numero, tribunal_consultado_em").eq("id", processoId).eq("empresa_id", empresaId).maybeSingle();
    if (!p) return falha("Processo não encontrado.");
    if (!p.numero) return falha("Cadastre o número do processo antes de buscar no tribunal.");
    if (p.tribunal_consultado_em && Date.now() - new Date(p.tribunal_consultado_em).getTime() < 60_000) return falha("Este processo acabou de ser consultado. Espere um minuto para buscar de novo.");
    const chave = await credencialDataJud();
    if (!chave) return falha("A consulta ao tribunal está desconectada. O escritório de contabilidade precisa ativar a chave do DataJud.");
    const r = await sincronizarProcesso(criarClienteAdmin(), { id: p.id, numero: p.numero }, chave, false);
    revalidar(empresaId);
    if (r.situacao === "erro") return falha(r.erro ?? "Não foi possível consultar o DataJud.");
    if (r.situacao === "nao_encontrado") return sucesso("O DataJud não tem este processo (número ainda não enviado pelo tribunal, processo em segredo de justiça ou número diferente).");
    return sucesso(r.novos ? `${r.novos} ${r.novos === 1 ? "movimentação nova entrou" : "movimentações novas entraram"} nos andamentos.` : "Consulta feita. Nenhuma movimentação nova.");
  });
}

/** Copia para o cadastro o juízo, a classe, os assuntos e a data de ajuizamento vindos do tribunal. */
export async function aplicarCapaTribunal(empresaId: string, processoId: string): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!idValido(processoId)) return falha("Processo inválido.");
    const { error } = await ctx.supabase.rpc("adv_processo_aplicar_capa", { p_processo_id: processoId });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso("Cadastro atualizado com os dados do tribunal.");
  });
}

export async function salvarAdvogado(empresaId: string, id: string | null, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao<{ id: string }>> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    const nome = texto(fd, "nome", 200);
    if (nome.length < 2) return falha("Revise os campos destacados.", { nome: ["Informe o nome."] });
    const perfil = texto(fd, "perfil_id", 40);
    const dados = {
      nome,
      genero: texto(fd, "genero", 1),
      categoria: texto(fd, "categoria", 20) || "advogado",
      oab_numero: texto(fd, "oab_numero", 12),
      oab_uf: texto(fd, "oab_uf", 2),
      cpf: texto(fd, "cpf", 14),
      email: texto(fd, "email", 200),
      telefone: texto(fd, "telefone", 20),
      perfil_id: idValido(perfil) ? perfil : "",
      ve_todos: fd.get("ve_todos") === "on",
      ativo: fd.has("ativo") ? fd.getAll("ativo").includes("on") : true,
    };
    const { data, error } = await ctx.supabase.rpc("adv_advogado_salvar", { p_empresa_id: empresaId, p_id: (idValido(id) ? id : null) as string, p_dados: dados as Json });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso(id ? "Cadastro atualizado." : "Cadastro incluído.", { id: data as string });
  });
}

// -----------------------------------------------------------------------------
// Clientes
// -----------------------------------------------------------------------------

export async function salvarCliente(empresaId: string, id: string | null, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao<{ id: string }>> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    const nome = texto(fd, "nome", 200);
    if (nome.length < 2) return falha("Revise os campos destacados.", { nome: ["Informe o nome do cliente."] });
    const campos = [
      "tipo_pessoa", "documento", "genero", "nacionalidade", "estado_civil", "profissao", "rg", "rg_orgao", "nascimento", "email", "telefone",
      "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf", "representante_nome", "representante_cpf", "representante_cargo", "observacoes",
    ];
    const dados: Record<string, string | boolean> = { nome };
    for (const c of campos) dados[c] = texto(fd, c, c === "observacoes" ? 2000 : 200);
    dados.consentimento = fd.get("consentimento") === "on";
    if (fd.has("ativo")) dados.ativo = fd.getAll("ativo").includes("on");
    const { data, error } = await ctx.supabase.rpc("adv_cliente_salvar", { p_empresa_id: empresaId, p_id: (idValido(id) ? id : null) as string, p_dados: dados as Json });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso(id ? "Cliente atualizado." : "Cliente cadastrado.", { id: data as string });
  });
}

// -----------------------------------------------------------------------------
// Processos, partes e andamentos
// -----------------------------------------------------------------------------

export async function salvarProcesso(empresaId: string, id: string | null, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao<{ id: string }>> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    const erros: Record<string, string[]> = {};
    const titulo = texto(fd, "titulo", 200);
    if (titulo.length < 3) erros.titulo = ["Informe o título (ex.: Ação de cobrança — Fulano x Beltrano)."];
    const numero = texto(fd, "numero", 30);
    if (numero && !cnjValido(numero)) erros.numero = ["Número inválido: confira os 20 números (o dígito verificador não confere)."];
    const cliente = texto(fd, "cliente_id", 40);
    if (!idValido(cliente)) erros.cliente_id = ["Escolha o cliente."];
    const valorTxt = texto(fd, "valor_causa", 30);
    const valor = valorTxt ? lerValorBR(valorTxt) : null;
    if (valorTxt && !valor) erros.valor_causa = ["Valor inválido (ex.: 15.000,00)."];
    if (Object.keys(erros).length) return falha("Revise os campos destacados.", erros);
    const responsavel = texto(fd, "responsavel_id", 40);
    const dados: Record<string, unknown> = {
      cliente_id: cliente,
      titulo,
      numero,
      tipo: texto(fd, "tipo", 20),
      area: texto(fd, "area", 20),
      classe: texto(fd, "classe", 150),
      assunto: texto(fd, "assunto", 200),
      orgao: texto(fd, "orgao", 150),
      comarca: texto(fd, "comarca", 100),
      uf: texto(fd, "uf", 2),
      tribunal: texto(fd, "tribunal", 60),
      polo: texto(fd, "polo", 10),
      valor_causa: valor ? valor.toFixed(2) : "",
      fase: texto(fd, "fase", 20),
      situacao: texto(fd, "situacao", 20),
      distribuido_em: texto(fd, "distribuido_em", 10),
      responsavel_id: idValido(responsavel) ? responsavel : "",
      observacoes: texto(fd, "observacoes", 4000),
    };
    if (fd.get("definir_equipe") === "1") dados.equipe = fd.getAll("equipe").map(String).filter(idValido);
    const { data, error } = await ctx.supabase.rpc("adv_processo_salvar", { p_empresa_id: empresaId, p_id: (idValido(id) ? id : null) as string, p_dados: dados as Json });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso(id ? "Processo atualizado." : "Processo cadastrado.", { id: data as string });
  });
}

export async function salvarParte(empresaId: string, processoId: string, id: string | null, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!idValido(processoId)) return falha("Processo inválido.");
    const nome = texto(fd, "nome", 200);
    if (nome.length < 2) return falha("Revise os campos destacados.", { nome: ["Informe o nome da parte."] });
    const campos = [
      "papel", "tipo_pessoa", "documento", "genero", "nacionalidade", "estado_civil", "profissao",
      "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf", "advogado_nome", "advogado_oab", "observacoes",
    ];
    const dados: Record<string, string> = { nome };
    for (const c of campos) dados[c] = texto(fd, c, 200);
    const { error } = await ctx.supabase.rpc("adv_parte_salvar", { p_processo_id: processoId, p_id: (idValido(id) ? id : null) as string, p_dados: dados as Json });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso(id ? "Parte atualizada." : "Parte incluída.");
  });
}

export async function excluirParte(empresaId: string, id: string): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!idValido(id)) return falha("Parte inválida.");
    const { error } = await ctx.supabase.rpc("adv_parte_excluir", { p_id: id });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso("Parte retirada do processo.");
  });
}

export async function registrarAndamento(empresaId: string, processoId: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!idValido(processoId)) return falha("Processo inválido.");
    const descricao = texto(fd, "descricao", 4000);
    if (descricao.length < 2) return falha("Revise os campos destacados.", { descricao: ["Escreva o andamento."] });
    const { error } = await ctx.supabase.rpc("adv_andamento_registrar", {
      p_processo_id: processoId,
      p_dados: { data: texto(fd, "data", 10), tipo: texto(fd, "tipo", 20), descricao } as Json,
    });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso("Andamento registrado.");
  });
}

export async function excluirAndamento(empresaId: string, id: string): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!idValido(id)) return falha("Andamento inválido.");
    const { error } = await ctx.supabase.rpc("adv_andamento_excluir", { p_id: id });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso("Andamento apagado.");
  });
}

// -----------------------------------------------------------------------------
// Documentos
// -----------------------------------------------------------------------------

function advogadoDoc(a: NonNullable<Awaited<ReturnType<typeof obterContextoAdv>>["advogado"]>): AdvogadoDoc {
  return { nome: a.nome, genero: (a.genero as AdvogadoDoc["genero"]) ?? null, categoria: a.categoria, oab_numero: a.oab_numero, oab_uf: a.oab_uf, email: a.email, telefone: a.telefone };
}

/** Novo documento a partir de um modelo (pronto do portal ou do escritório), já preenchido. */
export async function criarDocumento(empresaId: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao<{ id: string }>> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!ctx.advogado) return falha("Só os advogados cadastrados no escritório, com o próprio usuário, fazem documentos.");
    const modelo = texto(fd, "modelo", 80);
    const cliente = texto(fd, "cliente_id", 40);
    const processo = texto(fd, "processo_id", 40);
    const erros: Record<string, string[]> = {};
    if (!modelo) erros.modelo = ["Escolha o modelo."];
    if (!idValido(cliente)) erros.cliente_id = ["Escolha o cliente."];
    let base: { titulo: string; conteudo: string; categoria: string; codigo: string | null; id: string | null; pedeProcesso: boolean } | null = null;
    if (modelo.startsWith("pronto:")) {
      const p = modeloPronto(modelo.slice(7));
      if (p) base = { titulo: p.titulo, conteudo: p.conteudo, categoria: p.categoria, codigo: p.codigo, id: null, pedeProcesso: p.pedeProcesso };
    } else if (modelo.startsWith("proprio:") && idValido(modelo.slice(8))) {
      const { data } = await ctx.supabase.from("adv_modelos").select("id, titulo, conteudo, categoria, base_codigo").eq("id", modelo.slice(8)).eq("empresa_id", empresaId).maybeSingle();
      if (data) base = { titulo: data.titulo, conteudo: data.conteudo, categoria: data.categoria, codigo: null, id: data.id, pedeProcesso: Boolean(modeloPronto(data.base_codigo)?.pedeProcesso) };
    }
    if (modelo && !base) erros.modelo = ["Modelo não encontrado."];
    if (base?.pedeProcesso && !idValido(processo)) erros.processo_id = ["Este modelo precisa do processo."];
    if (Object.keys(erros).length || !base) return falha("Revise os campos destacados.", erros);
    const dados = await carregarDadosPreenchimento(ctx.supabase, empresaId, {
      clienteId: cliente,
      processoId: idValido(processo) ? processo : null,
      advogado: advogadoDoc(ctx.advogado),
    });
    if (!dados.cliente) return falha("Cliente não encontrado.");
    const titulo = (texto(fd, "titulo", 200) || `${base.titulo} — ${dados.cliente.nome}`).slice(0, 200);
    const { data, error } = await ctx.supabase.rpc("adv_documento_salvar", {
      p_empresa_id: empresaId,
      p_id: null as unknown as string,
      p_dados: {
        cliente_id: cliente,
        processo_id: idValido(processo) ? processo : "",
        modelo_codigo: base.codigo ?? "",
        modelo_id: base.id ?? "",
        categoria: base.categoria,
        titulo,
        conteudo: preencher(base.conteudo, dados),
      } as Json,
    });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso("Documento criado. Revise o texto e complete o que está destacado.", { id: data as string });
  });
}

/** Salva o texto do documento (uma nova versão). Campos {{...}} digitados no editor saem preenchidos. */
export async function salvarDocumento(empresaId: string, documentoId: string, titulo: string, conteudo: string): Promise<ResultadoAcao<{ versao: number }>> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!idValido(documentoId)) return falha("Documento inválido.");
    if (!ctx.advogado) return falha("Só os advogados cadastrados no escritório alteram documentos.");
    const t = titulo.trim().slice(0, 200);
    if (t.length < 3) return falha("Informe o título do documento.");
    if (!conteudo.trim()) return falha("O documento está vazio.");
    if (conteudo.length > 200000) return falha("O documento passou do tamanho máximo.");
    let texto = conteudo;
    if (temCampos(texto)) {
      const { data: doc } = await ctx.supabase.from("adv_documentos").select("cliente_id, processo_id").eq("id", documentoId).maybeSingle();
      if (!doc) return falha("Documento não encontrado.");
      const dados = await carregarDadosPreenchimento(ctx.supabase, empresaId, { clienteId: doc.cliente_id, processoId: doc.processo_id, advogado: advogadoDoc(ctx.advogado) });
      texto = preencher(texto, dados);
    }
    const { error } = await ctx.supabase.rpc("adv_documento_salvar", { p_empresa_id: empresaId, p_id: documentoId, p_dados: { titulo: t, conteudo: texto } as Json });
    if (error) return falha(mensagemErro(error));
    const { data: atual } = await ctx.supabase.from("adv_documentos").select("versao").eq("id", documentoId).maybeSingle();
    revalidar(empresaId);
    return sucesso(`Salvo (versão ${atual?.versao ?? "?"}).`, { versao: atual?.versao ?? 0 });
  });
}

/** Marca como final (sem pendências) ou reabre como rascunho. */
export async function definirStatusDocumento(empresaId: string, documentoId: string, status: "final" | "rascunho"): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!idValido(documentoId)) return falha("Documento inválido.");
    if (status === "final") {
      const { data: doc } = await ctx.supabase.from("adv_documentos").select("conteudo").eq("id", documentoId).maybeSingle();
      if (!doc) return falha("Documento não encontrado.");
      const faltam = pendencias(doc.conteudo);
      if (faltam.length) {
        return falha(`Complete as pendências antes de marcar como final: ${faltam.slice(0, 3).join(", ")}${faltam.length > 3 ? ` e mais ${faltam.length - 3}` : ""}.`);
      }
    }
    const { error } = await ctx.supabase.rpc("adv_documento_status", { p_id: documentoId, p_status: status });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso(status === "final" ? "Documento marcado como final." : "Documento reaberto como rascunho.");
  });
}

export async function excluirDocumento(empresaId: string, documentoId: string): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!idValido(documentoId)) return falha("Documento inválido.");
    const { error } = await ctx.supabase.rpc("adv_documento_excluir", { p_id: documentoId });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso("Rascunho apagado.");
  });
}

/** Volta o texto de uma versão anterior (vira uma versão nova; o histórico continua). */
export async function restaurarVersao(empresaId: string, documentoId: string, versaoId: string): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!idValido(documentoId) || !idValido(versaoId)) return falha("Versão inválida.");
    const { data: v } = await ctx.supabase.from("adv_documento_versoes").select("titulo, conteudo, versao").eq("id", versaoId).eq("documento_id", documentoId).maybeSingle();
    if (!v) return falha("Versão não encontrada.");
    const { error } = await ctx.supabase.rpc("adv_documento_salvar", { p_empresa_id: empresaId, p_id: documentoId, p_dados: { titulo: v.titulo, conteudo: v.conteudo } as Json });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso(`Texto da versão ${v.versao} restaurado (como versão nova).`);
  });
}

// -----------------------------------------------------------------------------
// Modelos do escritório
// -----------------------------------------------------------------------------

export async function salvarModelo(empresaId: string, id: string | null, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao<{ id: string }>> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    const erros: Record<string, string[]> = {};
    const titulo = texto(fd, "titulo", 150);
    const conteudo = String(fd.get("conteudo") ?? "").slice(0, 100000);
    const categoria = texto(fd, "categoria", 20);
    if (titulo.length < 3) erros.titulo = ["Informe o nome do modelo."];
    if (!conteudo.trim()) erros.conteudo = ["Escreva o texto do modelo."];
    if (!Object.hasOwn(CATEGORIAS_DOCUMENTO, categoria)) erros.categoria = ["Escolha a categoria."];
    if (Object.keys(erros).length) return falha("Revise os campos destacados.", erros);
    const dados = {
      titulo,
      conteudo,
      categoria,
      descricao: texto(fd, "descricao", 500),
      base_codigo: texto(fd, "base_codigo", 60),
      ativo: fd.has("ativo") ? fd.getAll("ativo").includes("on") : true,
    };
    const { data, error } = await ctx.supabase.rpc("adv_modelo_salvar", { p_empresa_id: empresaId, p_id: (idValido(id) ? id : null) as string, p_dados: dados as Json });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso(id ? "Modelo salvo." : "Modelo criado.", { id: data as string });
  });
}

/** Copia um modelo pronto para os modelos do escritório, para personalizar. */
export async function personalizarModelo(empresaId: string, codigo: string): Promise<ResultadoAcao<{ id: string }>> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    const p = modeloPronto(codigo);
    if (!p) return falha("Modelo não encontrado.");
    const { data, error } = await ctx.supabase.rpc("adv_modelo_salvar", {
      p_empresa_id: empresaId,
      p_id: null as unknown as string,
      p_dados: { titulo: `${p.titulo} (do escritório)`.slice(0, 150), conteudo: p.conteudo, categoria: p.categoria, descricao: p.descricao, base_codigo: p.codigo, ativo: true } as Json,
    });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso("Cópia criada nos modelos do escritório.", { id: data as string });
  });
}
