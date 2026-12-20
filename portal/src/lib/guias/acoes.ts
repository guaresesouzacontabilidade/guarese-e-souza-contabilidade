"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { falha, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";
import { hojeISO } from "@/lib/competencia";
import { formatarData } from "@/lib/formatos";
import { publicarGuiaPdf } from "./publicar-pdf";
import { tipoDaGuia } from "./atualizacao";
import { gerarDasAtualizado, situacaoIntegra } from "@/lib/integra-contador/conexao";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

function revalidar(empresaId: string) {
  revalidatePath(`/e/${empresaId}/agenda`);
  revalidatePath(`/e/${empresaId}/solicitacoes`, "layout");
  revalidatePath(`/e/${empresaId}/documentos`, "layout");
}

/** O cliente pede a guia atualizada (abre a solicitação ligada à guia, sem duplicar). */
export async function pedirGuiaAtualizada(empresaId: string, guiaId: string): Promise<ResultadoAcao> {
  if (!UUID.test(empresaId) || !UUID.test(guiaId)) return falha("Guia inválida.");
  const ctx = await obterContextoEmpresa(empresaId);
  const { data, error } = await ctx.supabase.rpc("solicitar_atualizacao_guia", { p_guia_id: guiaId });
  if (error || !data) return falha(mensagemErro(error));
  revalidar(empresaId);
  redirect(`/e/${empresaId}/solicitacoes/${data as string}`);
}

/** O escritório troca a guia vencida pela guia nova já publicada. */
export async function substituirGuia(empresaId: string, guiaAntigaId: string, _a: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  const nova = String(fd.get("guia_nova") ?? "");
  if (!UUID.test(empresaId) || !UUID.test(guiaAntigaId)) return falha("Guia inválida.");
  if (!UUID.test(nova)) return falha("Escolha a guia nova.", { guia_nova: ["Escolha a guia nova."] });
  const ctx = await obterContextoEmpresa(empresaId);
  const { error } = await ctx.supabase.rpc("guia_substituir", { p_guia_antiga: guiaAntigaId, p_guia_nova: nova });
  if (error) return falha(mensagemErro(error));
  revalidar(empresaId);
  return sucesso("Guia trocada. O cliente foi avisado e a solicitação foi concluída.");
}

/**
 * Gera o DAS atualizado pelo Integra Contador (Serpro), publica para o
 * cliente e troca pela guia vencida. Só com o Integra Contador ligado.
 */
export async function gerarDasPeloSerpro(empresaId: string, guiaAntigaId: string, _a: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  if (!UUID.test(empresaId) || !UUID.test(guiaAntigaId)) return falha("Guia inválida.");
  const data = String(fd.get("data") ?? hojeISO());
  if (!DATA.test(data) || data < hojeISO()) return falha("Escolha hoje ou uma data futura para o pagamento.", { data: ["Hoje ou depois."] });
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.equipe) return falha("Só a equipe do escritório gera a guia.");
  const situacao = await situacaoIntegra();
  if (!situacao.ativo) return falha(situacao.motivo ?? "Integra Contador desligado.");

  const [{ data: guia }, { data: empresa }] = await Promise.all([
    ctx.supabase.from("documentos").select("id, titulo, nome_original, competencia, vencimento").eq("id", guiaAntigaId).eq("empresa_id", empresaId).eq("categoria_codigo", "esc_guia").maybeSingle(),
    ctx.supabase.from("empresas").select("documento").eq("id", empresaId).maybeSingle(),
  ]);
  if (!guia || !empresa) return falha("Guia não encontrada.");
  const titulo = guia.titulo ?? guia.nome_original;
  if (tipoDaGuia(titulo) !== "das") return falha("A emissão automática é só para o DAS do Simples Nacional. Para as outras guias, emita no sistema oficial e escolha a guia nova abaixo.");

  let das: Awaited<ReturnType<typeof gerarDasAtualizado>>;
  try {
    das = await gerarDasAtualizado({ contribuinte: empresa.documento, competencia: guia.competencia, dataConsolidacao: data });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "O Serpro não respondeu.";
    await ctx.supabase.rpc("integra_contador_registrar", { p_servico: "gerar_das", p_empresa_id: empresaId, p_ok: false, p_erro: msg });
    return falha(msg);
  }
  await ctx.supabase.rpc("integra_contador_registrar", { p_servico: "gerar_das", p_empresa_id: empresaId, p_ok: true, p_erro: "" });

  const comp = guia.competencia.slice(0, 7);
  const publicada = await publicarGuiaPdf(ctx.supabase, {
    empresaId,
    competencia: guia.competencia,
    nomeArquivo: `DAS-${comp}-atualizado-${data}.pdf`,
    titulo: `${titulo.replace(/\s*\(atualizad[ao][^)]*\)\s*$/i, "")} (atualizado para ${formatarData(das.vencimento ?? data)})`,
    vencimento: das.vencimento ?? data,
    valor: das.total != null ? das.total.toFixed(2) : "",
    pdf: das.pdf,
  });
  if ("erro" in publicada) return falha(`O DAS foi gerado, mas ${publicada.erro}.`);
  const { error } = await ctx.supabase.rpc("guia_substituir", { p_guia_antiga: guiaAntigaId, p_guia_nova: publicada.documentoId });
  if (error) return falha(`O DAS novo foi publicado, mas a troca falhou: ${mensagemErro(error)}`);
  revalidar(empresaId);
  return sucesso("DAS atualizado gerado no Serpro, publicado para o cliente e trocado pela guia vencida.");
}
