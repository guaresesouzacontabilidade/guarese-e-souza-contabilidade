import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { LojaIndisponivel } from "@/components/loja/navegacao-loja";
import { FormPedidoCompra } from "@/components/loja/pedido-compra";
import { hojeLocal, obterContextoLoja } from "@/lib/gestao/contexto";
import { carregarDadosPedidoCompra } from "@/lib/gestao/compras-dados";

export const metadata: Metadata = { title: "Alterar pedido de compra" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ajustar o pedido que aguarda aprovação ou foi reprovado (volta para aprovação). */
export default async function PaginaEditarPedidoCompra({ params }: PageProps<"/e/[empresaId]/loja/compras/[pedidoId]/editar">) {
  const { empresaId, pedidoId } = await params;
  if (!UUID.test(pedidoId)) notFound();
  const ctx = await obterContextoLoja(empresaId);
  if (!ctx.lojaAtiva || ctx.notas) return <LojaIndisponivel empresaId={empresaId} equipe={ctx.equipe} ativa={ctx.lojaAtiva} notas={ctx.notas} />;
  if (!ctx.pode("compras.gerenciar")) notFound();

  const [{ data: ped }, { data: itens }, dados] = await Promise.all([
    ctx.supabase
      .from("compras_pedidos")
      .select("id, numero, situacao, fornecedor_id, previsao_entrega, primeiro_vencimento, parcelas, intervalo_dias, frete, desconto, observacao, decisao_motivo")
      .eq("id", pedidoId)
      .eq("empresa_id", empresaId)
      .maybeSingle(),
    ctx.supabase
      .from("compras_pedido_itens")
      .select("produto_id, quantidade, preco_unitario, medidas, espessura_cm, largura_cm")
      .eq("pedido_id", pedidoId)
      .order("ordem"),
    carregarDadosPedidoCompra(ctx.supabase, empresaId),
  ]);
  if (!ped) notFound();
  if (ped.situacao !== "aguardando" && ped.situacao !== "reprovado") redirect(`/e/${empresaId}/loja/compras/${pedidoId}`);

  return (
    <>
      <CabecalhoPagina
        titulo={`Alterar pedido de compra nº ${ped.numero}`}
        descricao="Salvando, o pedido volta para aprovação."
        voltar={{ href: `/e/${empresaId}/loja/compras/${pedidoId}`, rotulo: `Pedido nº ${ped.numero}` }}
      />
      {ped.situacao === "reprovado" && ped.decisao_motivo ? (
        <Alerta tom="perigo" titulo="Motivo da reprovação" className="mb-4">
          {ped.decisao_motivo}
        </Alerta>
      ) : null}
      <FormPedidoCompra
        empresaId={empresaId}
        fornecedores={dados.fornecedores}
        produtos={dados.produtos}
        hoje={hojeLocal()}
        podeGuardarGrade={ctx.gerente}
        inicial={{
          id: ped.id,
          fornecedor_id: ped.fornecedor_id,
          previsao_entrega: ped.previsao_entrega ?? "",
          primeiro_vencimento: ped.primeiro_vencimento,
          parcelas: ped.parcelas,
          intervalo_dias: ped.intervalo_dias,
          frete: Number(ped.frete) ? Number(ped.frete).toFixed(2) : "",
          desconto: Number(ped.desconto) ? Number(ped.desconto).toFixed(2) : "",
          observacao: ped.observacao ?? "",
          itens: (itens ?? []).map((i) => ({
            produto_id: i.produto_id,
            quantidade: Number(i.quantidade).toFixed(4),
            preco_unitario: Number(i.preco_unitario).toFixed(4),
            medidas: Array.isArray(i.medidas) ? (i.medidas as { comprimento_m: number; pecas: number }[]).map((m) => ({ comprimento_m: Number(m.comprimento_m), pecas: Number(m.pecas) })) : null,
            espessura_cm: i.espessura_cm ? Number(i.espessura_cm).toFixed(2) : undefined,
            largura_cm: i.largura_cm ? Number(i.largura_cm).toFixed(2) : undefined,
          })),
        }}
      />
    </>
  );
}
