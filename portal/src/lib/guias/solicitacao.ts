import "server-only";
import type { ContextoEmpresa } from "@/lib/auth/sessao";
import { hojeISO } from "@/lib/competencia";
import { formatarData } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";
import { situacaoIntegra } from "@/lib/integra-contador/conexao";
import { estimarAtualizacao, guiaFederal, mesesSelicNecessarios, tipoDaGuia } from "./atualizacao";
import { selicDosMeses } from "./selic";

/** Dados do cartão "Guia a atualizar" da solicitação. */
export async function dadosGuiaDaSolicitacao(ctx: ContextoEmpresa, empresaId: string, guiaId: string) {
  const hoje = hojeISO();
  const campos = "id, titulo, nome_original, competencia, vencimento, valor, created_at";
  const [{ data: g }, { data: troca }] = await Promise.all([
    ctx.supabase.from("documentos").select(campos).eq("id", guiaId).eq("empresa_id", empresaId).maybeSingle(),
    ctx.supabase.from("guia_substituicoes").select("guia_nova_id").eq("guia_antiga_id", guiaId).maybeSingle(),
  ]);
  if (!g) return null;
  const resumo = (d: { id: string; titulo: string | null; nome_original: string; competencia: string; vencimento: string | null; valor: number | string | null }) => ({
    id: d.id,
    titulo: d.titulo ?? d.nome_original,
    competencia: d.competencia,
    vencimento: d.vencimento,
    valor: d.valor == null ? null : Number(d.valor),
  });
  const guia = resumo(g);
  const tipo = tipoDaGuia(guia.titulo);
  let nova = null;
  if (troca?.guia_nova_id) {
    const { data: n } = await ctx.supabase.from("documentos").select(campos).eq("id", troca.guia_nova_id).maybeSingle();
    nova = n ? resumo(n) : null;
  }
  let estimativa = null;
  if (!nova && guia.vencimento && guia.vencimento < hoje) {
    const selic = guiaFederal(tipo) ? await selicDosMeses(mesesSelicNecessarios(guia.vencimento, hoje), hoje) : {};
    estimativa = estimarAtualizacao({ titulo: guia.titulo, principal: guia.valor, vencimento: guia.vencimento, pagamento: hoje, selic });
  }
  let opcoes: { id: string; rotulo: string }[] = [];
  let serpro = { ativo: false, motivo: null as string | null, das: tipo === "das" };
  if (ctx.equipe && !nova) {
    const [{ data: lista }, { data: trocadas }, sit] = await Promise.all([
      ctx.supabase
        .from("documentos")
        .select("id, titulo, nome_original, vencimento, valor")
        .eq("empresa_id", empresaId)
        .eq("direcao", "escritorio")
        .eq("categoria_codigo", "esc_guia")
        .not("publicado_em", "is", null)
        .is("excluido_em", null)
        .neq("id", guia.id)
        .gte("created_at", g.created_at)
        .order("created_at", { ascending: false })
        .limit(20),
      ctx.supabase.from("guia_substituicoes").select("guia_antiga_id").eq("empresa_id", empresaId),
      situacaoIntegra(),
    ]);
    const fora = new Set((trocadas ?? []).map((t) => t.guia_antiga_id));
    opcoes = (lista ?? [])
      .filter((d) => !fora.has(d.id))
      .map((d) => ({ id: d.id, rotulo: `${d.titulo ?? d.nome_original} · vence ${formatarData(d.vencimento)}${d.valor != null ? ` · ${formatarMoeda(Number(d.valor))}` : ""}` }));
    serpro = { ...sit, das: tipo === "das" };
  }
  return { guia, nova, estimativa, opcoes, serpro, hoje };
}
