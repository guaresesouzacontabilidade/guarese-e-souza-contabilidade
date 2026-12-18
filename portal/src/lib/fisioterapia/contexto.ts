import "server-only";
import { obterContextoEmpresa } from "@/lib/auth/sessao";

/**
 * Contexto da empresa com o estado da clínica de fisioterapia (o banco confere
 * de novo em cada operação): recepção, responsável e o fisioterapeuta ligado a
 * quem está usando o portal (os registros do prontuário são assinados por ele,
 * e só os fisioterapeutas da clínica leem o prontuário).
 */
export async function obterContextoFisio(empresaId: string) {
  const ctx = await obterContextoEmpresa(empresaId);
  const ativa = ctx.acesso.loja && ctx.acesso.gestao_modalidade === "fisioterapia";
  const { data: vinculado } = ativa
    ? await ctx.supabase
        .from("fisio_profissionais")
        .select("id, nome, profissao, crefito, crefito_regiao")
        .eq("empresa_id", empresaId)
        .eq("perfil_id", ctx.sessao.usuarioId)
        .eq("ativo", true)
        .maybeSingle()
    : { data: null };
  // Só o fisioterapeuta (com CREFITO) tem prontuário; os outros profissionais têm agenda e recebimento
  const profissional = vinculado?.profissao === "fisioterapeuta" && vinculado.crefito && vinculado.crefito_regiao
    ? { id: vinculado.id, nome: vinculado.nome, crefito: vinculado.crefito, crefito_regiao: vinculado.crefito_regiao }
    : null;
  const recepcao = ativa && (ctx.pode("gestao.vender") || Boolean(vinculado));
  return {
    ...ctx,
    clinicaAtiva: ativa,
    /** Recepção: agenda, pacientes, pacotes e recebimentos. */
    recepcao,
    /** Responsável: profissionais, serviços, configurações, repasse e estornos. */
    gerente: ativa && ctx.pode("gestao.gerenciar"),
    /** Fisioterapeuta ligado ao usuário: lê e registra o prontuário. */
    profissional,
    /** Profissional (de qualquer área) ligado ao usuário. */
    profissionalVinculado: vinculado ?? null,
  };
}

export type ContextoFisio = Awaited<ReturnType<typeof obterContextoFisio>>;
