import "server-only";
import type { ContextoEmpresa } from "@/lib/auth/sessao";

/**
 * Quem recebe os avisos de vencimento. Com os avisos automáticos aos clientes
 * em espera (Configurações do escritório → Lembretes), só o escritório é
 * avisado: a tela não promete ao cliente um aviso que não vai chegar.
 */
export async function fraseAvisoVencimento(supabase: ContextoEmpresa["supabase"]): Promise<string> {
  const { data } = await supabase.from("escritorio").select("avisos_clientes_ativos").eq("id", 1).maybeSingle();
  return data?.avisos_clientes_ativos === false
    ? "O escritório é avisado 30, 15 e 5 dias antes de vencer e no dia."
    : "O portal avisa 30, 15 e 5 dias antes de vencer e no dia.";
}
