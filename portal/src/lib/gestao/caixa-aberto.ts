import "server-only";
import type { ContextoEmpresa } from "@/lib/auth/sessao";

type Cliente = ContextoEmpresa["supabase"];

export interface CaixaAberto {
  id: string;
  caixa_nome: string;
  operador_id: string;
  aberto_em: string;
  operador: string | null;
}

/**
 * Os caixas abertos da empresa e o caixa em que esta pessoa vende: o próprio
 * ou, com o "caixa único" ligado (Loja › Caixa), o caixa aberto mais recente da loja. O
 * banco confere de novo em cada venda e recebimento.
 */
export async function caixaDoUsuario(supabase: Cliente, empresaId: string, usuarioId: string) {
  const [{ data: abertos }, { data: cfg }] = await Promise.all([
    supabase
      .from("caixa_sessoes")
      .select("id, caixa_nome, operador_id, aberto_em, operador:perfis!caixa_sessoes_operador_id_fkey(nome)")
      .eq("empresa_id", empresaId)
      .eq("status", "aberto")
      .order("aberto_em"),
    supabase.from("gestao_config").select("caixa_unico").eq("empresa_id", empresaId).maybeSingle(),
  ]);
  const lista: CaixaAberto[] = (abertos ?? []).map((s) => ({
    id: s.id,
    caixa_nome: s.caixa_nome,
    operador_id: s.operador_id,
    aberto_em: s.aberto_em,
    operador: (s.operador as { nome?: string } | null)?.nome ?? null,
  }));
  const caixaUnico = Boolean(cfg?.caixa_unico);
  const proprio = lista.filter((s) => s.operador_id === usuarioId).at(-1) ?? null;
  // Caixa único: o caixa aberto mais recentemente (o do dia), se houver mais de um esquecido aberto
  const caixa = proprio ?? (caixaUnico ? (lista.at(-1) ?? null) : null);
  return {
    abertos: lista,
    caixaUnico,
    /** Caixa em que a pessoa vende (null: precisa abrir um). */
    caixa,
    /** O caixa é da própria pessoa (quem abriu faz sangria e fecha). */
    proprio: Boolean(proprio),
  };
}
