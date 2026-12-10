"use server";

import { revalidatePath } from "next/cache";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { falha, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";
import type { Json } from "@/lib/supabase/database.types";
import { dadosOsParaEnvio, type FormaEntrega, type OsDaVendaEntrada } from "./venda-regras";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function revalidar(empresaId: string) {
  revalidatePath(`/e/${empresaId}/os`, "layout");
  revalidatePath(`/e/${empresaId}/loja`, "layout");
}

async function contexto(empresaId: string) {
  if (!UUID.test(empresaId)) throw new Error("Empresa inválida.");
  const ctx = await obterContextoEmpresa(empresaId);
  if (ctx.acesso.ferramentas_desligadas.includes("os")) throw new Error("As ordens de serviço não estão ligadas para esta empresa.");
  return ctx;
}

async function executar<T>(fn: () => Promise<ResultadoAcao<T>>): Promise<ResultadoAcao<T>> {
  try {
    return await fn();
  } catch (e) {
    return falha(e instanceof Error ? e.message : "Não foi possível concluir a operação.");
  }
}

/** "Gerar OS desta venda" (página da venda): quem vende ou opera as OS. */
export async function gerarOsDaVenda(empresaId: string, vendaId: string, dados: OsDaVendaEntrada): Promise<ResultadoAcao<{ id: string }>> {
  return executar(async () => {
    if (!UUID.test(vendaId)) return falha("Venda inválida.");
    const ctx = await contexto(empresaId);
    if (!ctx.pode("gestao.vender") && !ctx.pode("os.operar")) return falha("Você não tem acesso para abrir a OS da venda.");
    const p = dadosOsParaEnvio(dados);
    if (p.itens.some((i) => i.valor_unitario === "x" || !i.quantidade)) return falha("Confira a quantidade e o valor dos serviços.");
    const { data, error } = await ctx.supabase.rpc("os_salvar", {
      p_empresa_id: empresaId,
      p_id: null as unknown as string,
      p_dados: { ...p, venda_id: vendaId } as Json,
    });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso("OS da venda aberta e colocada na fila.", { id: data as string });
  });
}

/** Cadastro das formas de entrega (quem gerencia as OS). */
export async function salvarFormaEntrega(
  empresaId: string,
  id: string | null,
  dados: { nome: string; pede_endereco: boolean; meta_minutos: string; ativa: boolean },
): Promise<ResultadoAcao<{ id: string }>> {
  return executar(async () => {
    if (id && !UUID.test(id)) return falha("Forma de entrega inválida.");
    const ctx = await contexto(empresaId);
    if (!ctx.pode("os.gerenciar")) return falha("Só quem gerencia as ordens de serviço cadastra as formas de entrega.");
    const meta = String(dados.meta_minutos ?? "").trim();
    if (meta && !/^\d{1,5}$/.test(meta)) return falha("Meta de tempo em minutos (só números).");
    const { data, error } = await ctx.supabase.rpc("os_entrega_forma_salvar", {
      p_empresa_id: empresaId,
      p_id: id as string,
      p_dados: { nome: dados.nome.trim().slice(0, 60), pede_endereco: Boolean(dados.pede_endereco), meta_minutos: meta, ativa: dados.ativa !== false },
    });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso(id ? "Forma de entrega atualizada." : "Forma de entrega cadastrada.", { id: data as string });
  });
}

/** Opção "Toda venda gera OS" (gerente da Loja). */
export async function definirOsObrigatoria(empresaId: string, obrigatoria: boolean): Promise<ResultadoAcao> {
  return executar(async () => {
    const ctx = await contexto(empresaId);
    if (!ctx.pode("gestao.gerenciar")) return falha("Só o gerente da Loja muda essa opção.");
    const { error } = await ctx.supabase.rpc("loja_os_obrigatoria_definir", { p_empresa_id: empresaId, p_obrigatoria: obrigatoria });
    if (error) return falha(mensagemErro(error));
    revalidar(empresaId);
    return sucesso(obrigatoria ? "Pronto: toda venda agora sai com a OS." : "A OS na venda voltou a ser opcional.");
  });
}

/** Formas de entrega para editar a OS da venda. */
export async function formasEntregaOs(empresaId: string): Promise<FormaEntrega[]> {
  try {
    const ctx = await contexto(empresaId);
    const { data } = await ctx.supabase.rpc("os_entrega_formas_lista", { p_empresa_id: empresaId });
    return (data ?? []) as unknown as FormaEntrega[];
  } catch {
    return [];
  }
}
