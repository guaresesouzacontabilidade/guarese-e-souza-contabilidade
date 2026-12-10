import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { LojaIndisponivel } from "@/components/loja/navegacao-loja";
import { FormPedidoCompra } from "@/components/loja/pedido-compra";
import { hojeLocal, obterContextoLoja } from "@/lib/gestao/contexto";
import { carregarDadosPedidoCompra } from "@/lib/gestao/compras-dados";
import { somarDias } from "@/lib/gestao/compras";

export const metadata: Metadata = { title: "Novo pedido de compra" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Novo pedido de compra. Pela sugestão de compra do estoque, chega com
 * ?itens=<produto>:<quantidade>,... já preenchidos.
 */
export default async function PaginaNovoPedidoCompra({ params, searchParams }: PageProps<"/e/[empresaId]/loja/compras/novo">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoLoja(empresaId);
  if (!ctx.lojaAtiva || ctx.notas) return <LojaIndisponivel empresaId={empresaId} equipe={ctx.equipe} ativa={ctx.lojaAtiva} notas={ctx.notas} />;
  if (!ctx.pode("compras.gerenciar")) notFound();

  const { fornecedores, produtos } = await carregarDadosPedidoCompra(ctx.supabase, empresaId);
  const custos = new Map(produtos.map((p) => [p.id, p.custo]));
  const itens = (typeof sp.itens === "string" ? sp.itens.split(",") : [])
    .slice(0, 300)
    .map((par) => par.split(":"))
    .filter(([id, q]) => UUID.test(id ?? "") && /^\d+(\.\d+)?$/.test(q ?? "") && Number(q) > 0 && custos.has(id))
    // Sempre com 4 casas: "2.1250" não se confunde com milhar ao ler no padrão brasileiro
    .map(([id, q]) => ({ produto_id: id, quantidade: Number(q).toFixed(4), preco_unitario: custos.get(id) ? Number(custos.get(id)).toFixed(4) : "" }));
  const fornecedorInicial = typeof sp.fornecedor === "string" && fornecedores.some((f) => f.id === sp.fornecedor) ? sp.fornecedor : "";
  const hoje = hojeLocal();
  const prazo = fornecedores.find((f) => f.id === fornecedorInicial)?.prazo ?? 30;

  return (
    <>
      <CabecalhoPagina
        titulo="Novo pedido de compra"
        descricao="Lance o orçamento combinado com o fornecedor. Ele vai para aprovação; aprovado, vira contas a pagar."
        voltar={{ href: `/e/${empresaId}/loja/compras`, rotulo: "Pedidos de compra" }}
      />
      <FormPedidoCompra
        empresaId={empresaId}
        fornecedores={fornecedores}
        produtos={produtos}
        hoje={hoje}
        podeGuardarGrade={ctx.gerente}
        inicial={{
          id: null,
          fornecedor_id: fornecedorInicial,
          previsao_entrega: "",
          primeiro_vencimento: somarDias(hoje, prazo || 30),
          parcelas: 1,
          intervalo_dias: 30,
          frete: "",
          desconto: "",
          observacao: "",
          itens,
        }}
      />
    </>
  );
}
