"use server";

import { criarClienteServidor } from "@/lib/supabase/server";
import { dadosRequisicao } from "@/lib/requisicao";

/** Registra o login (após a verificação em duas etapas) e eventos de 2FA. */
export async function registrarAcessoMfa(evento?: "mfa_ativado" | "mfa_removido") {
  const supabase = await criarClienteServidor();
  const { ip, userAgent } = await dadosRequisicao();
  if (evento) {
    const { data } = await supabase.auth.getClaims();
    await supabase.rpc("registrar_evento", {
      p_acao: evento,
      p_entidade: "perfis",
      p_entidade_id: data?.claims?.sub,
      p_ip: ip ?? undefined,
      p_user_agent: userAgent ?? undefined,
    });
    if (evento === "mfa_removido") return;
  }
  await supabase.rpc("registrar_login", { p_ip: ip ?? undefined, p_user_agent: userAgent ?? undefined });
}

/**
 * Depois do código: mantém esta sessão até o fim do dia neste aparelho. Ao
 * fechar o portal ela fica travada e volta só com a senha (sem o código).
 */
export async function manterSessaoHoje(): Promise<boolean> {
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("sessao_manter_hoje");
  return !error;
}

/**
 * "Manter conectado neste aparelho" (marcado na entrada): depois do código, o
 * aparelho fica conectado por 30 dias. O banco decide se vale (só clientes de
 * empresas que permitem); devolve se ficou.
 */
export async function manterConectadoAgora(): Promise<boolean> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("sessao_manter_conectado");
  return !error && data != null;
}
