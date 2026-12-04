import "server-only";
import { obterContextoEmpresa } from "@/lib/auth/sessao";

/**
 * Contexto da empresa com o estado do escritório de advocacia (o banco confere
 * de novo em cada operação). Processos, clientes e documentos são sigilosos:
 * só o advogado ligado ao próprio usuário os lê; a equipe do escritório de
 * contabilidade nunca (pode só configurar e cadastrar os advogados).
 */
export async function obterContextoAdv(empresaId: string) {
  const ctx = await obterContextoEmpresa(empresaId);
  const ativa = ctx.acesso.loja && ctx.acesso.gestao_modalidade === "advocacia";
  const { data: advogado } =
    ativa && !ctx.equipe
      ? await ctx.supabase
          .from("adv_advogados")
          .select("id, nome, genero, categoria, oab_numero, oab_uf, email, telefone, ve_todos")
          .eq("empresa_id", empresaId)
          .eq("perfil_id", ctx.sessao.usuarioId)
          .eq("ativo", true)
          .maybeSingle()
      : { data: null };
  return {
    ...ctx,
    advocaciaAtiva: ativa,
    /** Advogado ligado a quem usa o portal (lê processos, clientes e documentos). */
    advogado: advogado ?? null,
    /** Quem gerencia a empresa: configurações e cadastro dos advogados. */
    gerente: ativa && ctx.pode("gestao.gerenciar"),
  };
}

export type ContextoAdv = Awaited<ReturnType<typeof obterContextoAdv>>;
