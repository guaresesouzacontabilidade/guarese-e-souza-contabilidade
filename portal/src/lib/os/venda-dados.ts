import "server-only";
import type { obterContextoEmpresa } from "@/lib/auth/sessao";
import type { FormaEntrega, OsVendaConfig, ServicoOsVenda } from "./venda-regras";

type Ctx = Awaited<ReturnType<typeof obterContextoEmpresa>>;

/** As OS estão ligadas e a pessoa pode abrir a OS da venda (vende ou opera as OS)? */
export function podeOsNaVenda(ctx: Ctx) {
  return !ctx.acesso.ferramentas_desligadas.includes("os") && (ctx.pode("gestao.vender") || ctx.pode("os.operar"));
}

/** Formas de entrega, serviços e a opção "toda venda gera OS" (null quando as OS não valem aqui). */
export async function carregarOsVenda(ctx: Ctx, empresaId: string): Promise<OsVendaConfig | null> {
  if (!podeOsNaVenda(ctx)) return null;
  const [formasR, servicosR, cfgR] = await Promise.all([
    ctx.supabase.rpc("os_entrega_formas_lista", { p_empresa_id: empresaId }),
    ctx.supabase.rpc("os_servicos_para_venda", { p_empresa_id: empresaId }),
    ctx.supabase.from("gestao_config").select("os_obrigatoria").eq("empresa_id", empresaId).maybeSingle(),
  ]);
  if (formasR.error) return null;
  const formas = ((formasR.data ?? []) as unknown as FormaEntrega[]).map((f) => ({ ...f, meta_minutos: f.meta_minutos ?? null }));
  const servicos = ((servicosR.data ?? []) as unknown as { id: string; nome: string; unidade: string; valor_unitario: number | string }[]).map(
    (s): ServicoOsVenda => ({ id: s.id, nome: s.nome, unidade: s.unidade, valor_unitario: String(s.valor_unitario ?? 0) }),
  );
  return { obrigatoria: cfgR.data?.os_obrigatoria === true, formas, servicos };
}
