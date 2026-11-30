"use server";

import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/lib/auth/sessao";
import { falha, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";
import type { Json } from "@/lib/supabase/database.types";
import { lerNumero, type ItemPedidoEntrada } from "./compras";

/**
 * Pedidos de compra da loja. A tela só ajuda: quem pode lançar, aprovar,
 * cancelar ou receber é conferido de novo pelo banco em cada operação.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

function revalidarCompras(empresaId: string) {
  revalidatePath(`/e/${empresaId}/loja`, "layout");
  revalidatePath(`/e/${empresaId}/financeiro`, "layout");
}

export interface PedidoCompraEntrada {
  id: string | null;
  fornecedor_id: string;
  previsao_entrega: string;
  primeiro_vencimento: string;
  parcelas: string;
  intervalo_dias: string;
  frete: string;
  desconto: string;
  observacao: string;
  itens: ItemPedidoEntrada[];
}

/** Lança ou altera o pedido (vai para aprovação). Devolve o id do pedido. */
export async function salvarPedidoCompra(empresaId: string, p: PedidoCompraEntrada): Promise<ResultadoAcao<{ id: string }>> {
  if (!UUID.test(empresaId)) return falha("Empresa inválida.");
  const ctx = await exigirPermissao(empresaId, "compras.gerenciar");
  const erros: Record<string, string[]> = {};
  if (!UUID.test(p.fornecedor_id ?? "")) erros.fornecedor_id = ["Escolha o fornecedor."];
  if (!DATA.test(p.primeiro_vencimento ?? "")) erros.primeiro_vencimento = ["Informe o vencimento da 1ª parcela."];
  if (p.previsao_entrega && !DATA.test(p.previsao_entrega)) erros.previsao_entrega = ["Data inválida."];
  const parcelas = Number(p.parcelas) || 1;
  if (parcelas < 1 || parcelas > 24) erros.parcelas = ["De 1 a 24 parcelas."];
  const intervalo = Number(p.intervalo_dias) || 30;
  if (intervalo < 1 || intervalo > 90) erros.intervalo_dias = ["De 1 a 90 dias."];
  const frete = p.frete ? lerNumero(p.frete) : null;
  const desconto = p.desconto ? lerNumero(p.desconto) : null;
  if (p.frete && (!frete || frete.isNegative())) erros.frete = ["Valor inválido."];
  if (p.desconto && (!desconto || desconto.isNegative())) erros.desconto = ["Valor inválido."];
  const itens: Record<string, unknown>[] = [];
  for (const i of Array.isArray(p.itens) ? p.itens.slice(0, 300) : []) {
    const preco = lerNumero(i.preco_unitario);
    if (!UUID.test(i.produto_id ?? "") || !preco || preco.isNegative()) {
      erros.itens = ["Confira o preço de cada produto."];
      break;
    }
    const medidas = Array.isArray(i.medidas)
      ? i.medidas
          .slice(0, 60)
          .filter((m) => Number.isFinite(m?.comprimento_m) && Number.isInteger(m?.pecas) && m.pecas > 0)
          .map((m) => ({ comprimento_m: Math.round(m.comprimento_m * 100) / 100, pecas: m.pecas }))
      : [];
    if (medidas.length) {
      // Por medidas: o servidor do banco calcula a quantidade pela unidade do produto
      if (medidas.some((m) => m.comprimento_m < 0.1 || m.comprimento_m > 30 || m.pecas > 1_000_000)) {
        erros.itens = ["Confira os comprimentos e as peças das medidas."];
        break;
      }
      const esp = i.espessura_cm ? lerNumero(i.espessura_cm) : null;
      const lar = i.largura_cm ? lerNumero(i.largura_cm) : null;
      if ((i.espessura_cm && (!esp || esp.lte(0))) || (i.largura_cm && (!lar || lar.lte(0)))) {
        erros.itens = ["Confira a espessura e a largura (bitola) das medidas."];
        break;
      }
      itens.push({
        produto_id: i.produto_id,
        preco_unitario: preco.toDecimalPlaces(4).toString(),
        medidas,
        espessura_cm: esp ? esp.toDecimalPlaces(2).toString() : null,
        largura_cm: lar ? lar.toDecimalPlaces(2).toString() : null,
      });
      continue;
    }
    const q = lerNumero(i.quantidade);
    if (!q || q.lte(0)) {
      erros.itens = ["Confira a quantidade e o preço de cada produto."];
      break;
    }
    itens.push({ produto_id: i.produto_id, quantidade: q.toDecimalPlaces(4).toString(), preco_unitario: preco.toDecimalPlaces(4).toString() });
  }
  if (!itens.length && !erros.itens) erros.itens = ["Inclua ao menos um produto."];
  if (Object.keys(erros).length) return falha("Confira os campos destacados.", erros);

  const { data, error } = await ctx.supabase.rpc("compras_pedido_salvar", {
    p_empresa_id: empresaId,
    p_id: p.id && UUID.test(p.id) ? p.id : (null as unknown as string),
    p_dados: {
      fornecedor_id: p.fornecedor_id,
      previsao_entrega: p.previsao_entrega || null,
      primeiro_vencimento: p.primeiro_vencimento,
      parcelas,
      intervalo_dias: intervalo,
      frete: frete ? frete.toDecimalPlaces(2).toString() : "0",
      desconto: desconto ? desconto.toDecimalPlaces(2).toString() : "0",
      observacao: (p.observacao ?? "").slice(0, 1000),
      itens,
    } as unknown as Json,
  });
  if (error) return falha(mensagemErro(error));
  revalidarCompras(empresaId);
  return sucesso(p.id ? "Pedido alterado e enviado para aprovação." : "Pedido lançado e enviado para aprovação.", { id: String(data) });
}

export async function decidirPedidoCompra(empresaId: string, pedidoId: string, aprovar: boolean, motivo?: string): Promise<ResultadoAcao> {
  if (!UUID.test(empresaId) || !UUID.test(pedidoId)) return falha("Pedido inválido.");
  const ctx = await exigirPermissao(empresaId, "compras.aprovar");
  const { error } = await ctx.supabase.rpc("compras_pedido_decidir", {
    p_id: pedidoId,
    p_aprovar: aprovar,
    p_motivo: (motivo ?? "").trim().slice(0, 500) || (null as unknown as string),
  });
  if (error) return falha(mensagemErro(error));
  revalidarCompras(empresaId);
  return sucesso(aprovar ? "Pedido aprovado: as parcelas já estão no contas a pagar." : "Pedido reprovado. Quem lançou foi avisado.");
}

export async function cancelarPedidoCompra(empresaId: string, pedidoId: string, motivo: string): Promise<ResultadoAcao> {
  if (!UUID.test(empresaId) || !UUID.test(pedidoId)) return falha("Pedido inválido.");
  const ctx = await exigirPermissao(empresaId, "compras.gerenciar");
  const { error } = await ctx.supabase.rpc("compras_pedido_cancelar", { p_id: pedidoId, p_motivo: (motivo ?? "").trim().slice(0, 500) });
  if (error) return falha(mensagemErro(error));
  revalidarCompras(empresaId);
  return sucesso("Pedido cancelado. As contas a pagar dele foram canceladas.");
}

export interface RecebimentoEntrada {
  documento_fiscal_id: string | null;
  nota_pdf_id: string | null;
  itens: { item_id: string; quantidade: string }[];
}

/** Liga ao pedido a nota de compra que já deu entrada no estoque. */
export async function receberNotaPedido(
  empresaId: string,
  pedidoId: string,
  r: RecebimentoEntrada,
): Promise<ResultadoAcao<{ completo: boolean; confirmadas: number }>> {
  if (!UUID.test(empresaId) || !UUID.test(pedidoId)) return falha("Pedido inválido.");
  const doc = r.documento_fiscal_id && UUID.test(r.documento_fiscal_id) ? r.documento_fiscal_id : null;
  const pdf = r.nota_pdf_id && UUID.test(r.nota_pdf_id) ? r.nota_pdf_id : null;
  if (!doc === !pdf) return falha("Escolha a nota de compra.");
  const itens: { item_id: string; quantidade: string }[] = [];
  for (const i of Array.isArray(r.itens) ? r.itens.slice(0, 300) : []) {
    const q = lerNumero(i.quantidade);
    if (!UUID.test(i.item_id ?? "") || (i.quantidade && (!q || q.isNegative()))) return falha("Confira as quantidades recebidas.");
    if (q && q.gt(0)) itens.push({ item_id: i.item_id, quantidade: q.toDecimalPlaces(4).toString() });
  }
  if (!itens.length) return falha("Informe a quantidade de ao menos um produto que veio nesta nota.");
  const ctx = await exigirPermissao(empresaId, "compras.gerenciar");
  const { data, error } = await ctx.supabase.rpc("compras_receber_nota", {
    p_pedido_id: pedidoId,
    p_documento_fiscal_id: doc as unknown as string,
    p_nota_pdf_id: pdf as unknown as string,
    p_itens: itens as unknown as Json,
  });
  if (error) return falha(mensagemErro(error));
  const res = (data ?? {}) as { completo?: boolean; contas_da_nota_ja_confirmadas?: number };
  revalidarCompras(empresaId);
  const confirmadas = Number(res.contas_da_nota_ja_confirmadas ?? 0);
  return sucesso(
    res.completo
      ? "Nota ligada. Pedido recebido por completo: as contas a pagar agora são as da nota."
      : "Nota ligada. O pedido fica “recebido em parte” até chegar o resto.",
    { completo: !!res.completo, confirmadas },
  );
}

/** Grade de comprimentos do produto (para lançar o pedido por medidas). */
export async function salvarComprimentosProduto(empresaId: string, produtoId: string, comprimentos: number[]): Promise<ResultadoAcao<{ comprimentos: number[] }>> {
  if (!UUID.test(empresaId) || !UUID.test(produtoId)) return falha("Produto inválido.");
  const lista = (Array.isArray(comprimentos) ? comprimentos : []).filter((c) => Number.isFinite(c)).slice(0, 40);
  if (lista.some((c) => c < 0.1 || c > 30)) return falha("Cada comprimento precisa ser de 0,10 a 30 metros.");
  const ctx = await exigirPermissao(empresaId, "gestao.gerenciar");
  const { data, error } = await ctx.supabase.rpc("gestao_produto_comprimentos", {
    p_empresa_id: empresaId,
    p_produto_id: produtoId,
    p_comprimentos: lista,
  });
  if (error) return falha(mensagemErro(error));
  revalidatePath(`/e/${empresaId}/loja`, "layout");
  return sucesso("Grade de comprimentos salva.", { comprimentos: ((data ?? []) as number[]).map(Number) });
}
