import "server-only";
import { carregarCustosProdutos } from "./dados";
import { bitolaDaDescricao } from "./compras";
import type { FornecedorCompra, ProdutoCompra } from "@/components/loja/pedido-compra";
import type { obterContextoEmpresa } from "@/lib/auth/sessao";

type Supa = Awaited<ReturnType<typeof obterContextoEmpresa>>["supabase"];

/** Fornecedores ativos e produtos ativos (com o último custo) para o formulário do pedido de compra. */
export async function carregarDadosPedidoCompra(supabase: Supa, empresaId: string): Promise<{ fornecedores: FornecedorCompra[]; produtos: ProdutoCompra[] }> {
  const [{ data: forn }, { data: prods }, custos] = await Promise.all([
    supabase
      .from("contrapartes")
      .select("id, nome, prazo_pagamento_dias")
      .eq("empresa_id", empresaId)
      .eq("ativo", true)
      .contains("papeis", ["fornecedor"])
      .order("nome")
      .limit(3000),
    supabase
      .from("nfe_produtos")
      .select("id, codigo, descricao, unidade, gtin, grupo, espessura_cm, largura_cm, comprimentos_grade")
      .eq("empresa_id", empresaId)
      .eq("ativo", true)
      .order("descricao")
      .limit(5000),
    carregarCustosProdutos(supabase, empresaId).catch(() => new Map()),
  ]);
  return {
    fornecedores: (forn ?? []).map((f) => ({ id: f.id, nome: f.nome, prazo: f.prazo_pagamento_dias ?? null })),
    produtos: (prods ?? []).map((p) => {
      const c = custos.get(p.id);
      const custo = c?.preco_custo ?? c?.custo_medio ?? null;
      // Bitola: a do cadastro; sem ela, a escrita no nome ("VIGOTA 5x14")
      const doNome = p.espessura_cm && p.largura_cm ? null : bitolaDaDescricao(p.descricao);
      return {
        id: p.id,
        codigo: p.codigo,
        descricao: p.descricao,
        unidade: p.unidade,
        gtin: p.gtin,
        grupo: p.grupo,
        custo: custo ? Number(custo) : null,
        espessura: p.espessura_cm ? Number(p.espessura_cm) : (doNome?.espessura ?? null),
        largura: p.largura_cm ? Number(p.largura_cm) : (doNome?.largura ?? null),
        bitolaDoNome: Boolean(doNome),
        comprimentos: p.comprimentos_grade?.length ? p.comprimentos_grade.map(Number) : null,
      };
    }),
  };
}
