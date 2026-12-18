import "server-only";
import { logoDoCliente } from "@/lib/marca/logos-relatorio";
import type { ContextoAdv } from "./contexto";
import { enderecoFrase, type AdvogadoDoc, type DadosPreenchimento, type EscritorioDoc, type PessoaDoc } from "./preencher";
import type { IdentidadeEscritorio } from "./pdf";
import { carregarTimbre } from "./timbre";
import type { EstadoCivil } from "./rotulos";

/**
 * Leituras do escritório de advocacia para os documentos, sempre com o
 * cliente do Supabase de quem pediu (as regras de acesso do banco valem).
 */

type Supa = ContextoAdv["supabase"];

const CAMPOS_PESSOA =
  "tipo_pessoa, nome, documento, genero, nacionalidade, estado_civil, profissao, cep, logradouro, numero, complemento, bairro, cidade, uf";
const CAMPOS_ADVOGADO = "id, nome, genero, categoria, oab_numero, oab_uf, email, telefone";

/** Hoje no fuso do escritório (AAAA-MM-DD). */
export function hojeEscritorio(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Araguaina" }).format(new Date());
}

/** Identidade do escritório para o timbre e os campos (nome, CNPJ, OAB, endereço, cidade e logo). */
export async function carregarEscritorio(supabase: Supa, empresaId: string): Promise<EscritorioDoc & { logo: IdentidadeEscritorio["logo"] }> {
  const [{ data: e }, { data: cfg }] = await Promise.all([
    supabase
      .from("empresas")
      .select("razao_social, nome_fantasia, documento, logo_path, logradouro, numero, complemento, bairro, cidade, uf, cep, telefone, email")
      .eq("id", empresaId)
      .maybeSingle(),
    supabase.from("adv_config").select("nome_escritorio, registro_oab, endereco, cidade_documentos, telefone, email").eq("empresa_id", empresaId).maybeSingle(),
  ]);
  return {
    nome: cfg?.nome_escritorio ?? e?.nome_fantasia ?? e?.razao_social ?? "Escritório de advocacia",
    documento: e?.documento ?? null,
    registro_oab: cfg?.registro_oab ?? null,
    endereco: cfg?.endereco ?? (e ? enderecoFrase(e) : null),
    cidade: cfg?.cidade_documentos ?? ([e?.cidade, e?.uf].filter(Boolean).join("/") || ""),
    telefone: cfg?.telefone ?? e?.telefone ?? null,
    email: cfg?.email ?? e?.email ?? null,
    logo: await logoDoCliente(supabase, e?.logo_path),
  };
}

/** Identidade para o PDF e o Word: o timbre padrão e, se o escritório enviou, o papel timbrado dele. */
export async function identidadeArquivo(supabase: Supa, empresaId: string): Promise<IdentidadeEscritorio> {
  const [e, timbre] = await Promise.all([carregarEscritorio(supabase, empresaId), carregarTimbre(supabase, empresaId)]);
  return { nome: e.nome, documento: e.documento, registro_oab: e.registro_oab, endereco: e.endereco, telefone: e.telefone, email: e.email, logo: e.logo, timbre };
}

function pessoa(linha: Record<string, unknown> | null): PessoaDoc | null {
  if (!linha) return null;
  return { ...(linha as unknown as PessoaDoc), estado_civil: (linha.estado_civil as EstadoCivil | null) ?? null };
}

/** Dados para preencher um documento do cliente (e do processo, se houver). */
export async function carregarDadosPreenchimento(
  supabase: Supa,
  empresaId: string,
  opcoes: { clienteId: string; processoId: string | null; advogado: AdvogadoDoc | null },
): Promise<DadosPreenchimento> {
  const [{ data: cliente }, processo, escritorio] = await Promise.all([
    supabase
      .from("adv_clientes")
      .select(`${CAMPOS_PESSOA}, rg, rg_orgao, email, telefone, representante_nome, representante_cpf, representante_cargo`)
      .eq("id", opcoes.clienteId)
      .eq("empresa_id", empresaId)
      .maybeSingle(),
    opcoes.processoId
      ? supabase
          .from("adv_processos")
          .select("id, numero, titulo, area, classe, assunto, orgao, comarca, uf, tribunal, valor_causa, responsavel_id")
          .eq("id", opcoes.processoId)
          .eq("empresa_id", empresaId)
          .maybeSingle()
          .then((r) => r.data)
      : Promise.resolve(null),
    carregarEscritorio(supabase, empresaId),
  ]);
  let parte: PessoaDoc | null = null;
  let equipe: AdvogadoDoc[] = opcoes.advogado ? [opcoes.advogado] : [];
  if (processo) {
    const [{ data: partes }, { data: time }] = await Promise.all([
      supabase.from("adv_partes").select(CAMPOS_PESSOA).eq("processo_id", processo.id).eq("papel", "contraria").order("created_at").limit(1),
      supabase.from("adv_processo_advogados").select(`advogado:adv_advogados(${CAMPOS_ADVOGADO})`).eq("processo_id", processo.id),
    ]);
    parte = pessoa((partes?.[0] as Record<string, unknown> | undefined) ?? null);
    const { data: responsavel } = await supabase.from("adv_advogados").select(CAMPOS_ADVOGADO).eq("id", processo.responsavel_id).maybeSingle();
    const lista = [responsavel, ...(time ?? []).map((t) => t.advogado as unknown as AdvogadoDoc | null)].filter((a): a is NonNullable<typeof a> => Boolean(a));
    // Quem faz o documento entra também (assina)
    if (opcoes.advogado && !lista.some((a) => a.nome === opcoes.advogado!.nome)) lista.unshift(opcoes.advogado as never);
    // Só advogados (com OAB) na qualificação dos procuradores
    equipe = (lista as AdvogadoDoc[]).filter((a) => a.categoria === "advogado");
  }
  return {
    cliente: pessoa(cliente as Record<string, unknown> | null),
    parte,
    processo: processo
      ? {
          numero: processo.numero,
          titulo: processo.titulo,
          area: processo.area,
          classe: processo.classe,
          assunto: processo.assunto,
          orgao: processo.orgao,
          comarca: processo.comarca,
          uf: processo.uf,
          tribunal: processo.tribunal,
          valor_causa: processo.valor_causa,
        }
      : null,
    advogado: opcoes.advogado,
    equipe,
    escritorio,
    hoje: hojeEscritorio(),
  };
}
