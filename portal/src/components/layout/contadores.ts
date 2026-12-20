"use server";

import { obterSessao } from "@/lib/auth/sessao";
import { hojeISO, somarDias } from "@/lib/competencia";

/**
 * Contadores discretos do menu (o que espera alguém). Tudo pela sessão da
 * pessoa: as regras de acesso do banco só contam o que ela pode ver. A chave
 * é o endereço do item no menu; item sem contador não aparece na resposta.
 */
export async function contadoresMenu(empresaId: string | null): Promise<Record<string, number>> {
  const s = await obterSessao();
  if (!s?.perfil) return {};
  const db = s.supabase;
  const hoje = hojeISO();
  const r: Record<string, number> = {};
  const contar = async (href: string, consulta: PromiseLike<{ count: number | null }>) => {
    const { count } = await consulta;
    if (count) r[href] = count;
  };

  if (empresaId) {
    if (!/^[0-9a-f-]{36}$/i.test(empresaId)) return {};
    const base = `/e/${empresaId}`;
    await Promise.all([
      contar(`${base}/pendencias`, db.from("checklist_itens").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).in("status", ["pendente", "correcao"])),
      contar(
        `${base}/mensagens`,
        db.from("conversas").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).eq("status", "aberta").eq("aguardando", s.perfil.tipo === "cliente" ? "cliente" : "escritorio"),
      ),
      contar(`${base}/vencimentos`, db.from("vencimentos").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).eq("situacao", "ativo").lte("validade", somarDias(hoje, 15))),
      contar(
        `${base}/financeiro/pagar`,
        db.from("lancamentos").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).eq("tipo", "pagar").in("situacao", ["aberto", "parcial"]).eq("status_revisao", "confirmado").lt("data_vencimento", hoje),
      ),
    ]);
    return r;
  }

  if (s.perfil.tipo === "cliente") return r;
  await Promise.all([
    contar(
      "/escritorio/documentos",
      db
        .from("documentos")
        .select("id", { count: "exact", head: true })
        .eq("direcao", "cliente")
        .eq("upload_status", "concluido")
        .is("excluido_em", null)
        .is("zip_origem_id", null)
        .in("status", ["recebido", "em_analise"]),
    ),
    contar("/escritorio/mensagens", db.from("conversas").select("id", { count: "exact", head: true }).eq("status", "aberta").eq("aguardando", "escritorio")),
    contar("/escritorio/solicitacoes", db.from("solicitacoes").select("id", { count: "exact", head: true }).in("status", ["aberta", "em_andamento"]).is("responsavel_id", null)),
    contar(
      "/escritorio/obrigacoes",
      db
        .from("tarefas")
        .select("id", { count: "exact", head: true })
        .in("status", ["pendente", "em_andamento", "aguardando_cliente", "em_revisao"])
        .or(`prazo_legal.lt.${hoje},and(prazo_legal.is.null,prazo_interno.lt.${hoje})`),
    ),
  ]);
  return r;
}
