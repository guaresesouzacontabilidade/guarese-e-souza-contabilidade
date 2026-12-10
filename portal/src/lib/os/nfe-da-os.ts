import "server-only";
import type { ContextoEmpresa } from "@/lib/auth/sessao";
import type { PedidoNfe } from "@/lib/nfe-emissao/acoes";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarDocumento } from "@/lib/formatos";

type Cliente = ContextoEmpresa["supabase"];

/** Forma do recebimento da OS → código da NF-e (tPag). */
const TPAG: Record<string, string> = {
  dinheiro: "01",
  pix: "17",
  cartao_debito: "04",
  cartao_credito: "03",
  transferencia: "18",
  a_receber: "05",
  outro: "99",
};
const ROTULO: Record<string, string> = {
  dinheiro: "Dinheiro",
  pix: "PIX",
  cartao_debito: "Débito",
  cartao_credito: "Crédito",
  transferencia: "Transferência",
  a_receber: "A receber",
  outro: "Outro",
};

/**
 * Monta o pedido da NF-e com os produtos usados numa ordem de serviço:
 * quantidade, preço e desconto de cada produto, a forma do maior recebimento
 * e o cliente, quando já estiver cadastrado como destinatário. A mão de obra
 * não entra: vai na nota de serviço (NFS-e), à parte.
 */
export async function pedidoDaOs(supabase: Cliente, empresaId: string, osId: string): Promise<{ numero: number; pedido: PedidoNfe; avisos: string[] } | null> {
  const { data: o } = await supabase
    .from("os_ordens")
    .select("id, numero, etapa, cliente_nome, cliente_documento, nfe_emissao_id, os_produtos(posicao, produto_id, quantidade, preco_unitario, desconto), os_pagamentos(forma, valor, cancelado_em)")
    .eq("id", osId)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (!o || o.etapa === "cancelada") return null;
  const produtos = [...((o.os_produtos as { posicao: number; produto_id: string; quantidade: number; preco_unitario: number; desconto: number }[] | null) ?? [])].sort(
    (a, b) => a.posicao - b.posicao,
  );
  if (!produtos.length) return null;

  const avisos: string[] = [];
  if (o.nfe_emissao_id) avisos.push("Esta OS já tem uma NF-e dos produtos ligada. Confira antes de emitir outra.");
  let destinatarioId = "";
  if (o.cliente_documento) {
    const { data: d } = await supabase.from("nfe_destinatarios").select("id").eq("empresa_id", empresaId).eq("documento", o.cliente_documento).maybeSingle();
    destinatarioId = d?.id ?? "";
  }
  if (!destinatarioId) {
    avisos.push(
      o.cliente_documento
        ? `O cliente ${o.cliente_nome} (${formatarDocumento(o.cliente_documento)}) ainda não está cadastrado como destinatário da NF-e: cadastre-o com o endereço no campo do cliente abaixo.`
        : "A OS não tem CPF/CNPJ do cliente. Escolha ou cadastre o destinatário abaixo.",
    );
  }

  const desconto = produtos.reduce((s, p) => s.plus(dec(p.desconto)), dec(0));
  const pagamentos = ((o.os_pagamentos as { forma: string; valor: number; cancelado_em: string | null }[] | null) ?? [])
    .filter((p) => !p.cancelado_em)
    .sort((a, b) => dec(b.valor).comparedTo(dec(a.valor)));
  const forma = pagamentos[0]?.forma ?? "outro";
  const informacoes = [`Produtos da OS nº ${o.numero}. A mão de obra (serviços) é cobrada em nota de serviço à parte.`];
  if (pagamentos.length > 1) informacoes.push(`Recebimentos da OS: ${pagamentos.map((p) => `${ROTULO[p.forma] ?? p.forma} ${formatarMoeda(p.valor)}`).join(" + ")}.`);

  return {
    numero: Number(o.numero),
    avisos,
    pedido: {
      emitente_id: "",
      operacao_id: "",
      destinatario_id: destinatarioId,
      itens: produtos.map((p) => ({ produto_id: p.produto_id, quantidade: dec(p.quantidade).toFixed(4), valor_unitario: dec(p.preco_unitario).toString() })),
      frete: "",
      desconto: desconto.gt(0) ? desconto.toFixed(2) : "",
      transporte: { modalidade: 9 },
      pagamento: {
        forma: TPAG[forma] ?? "99",
        descricao: (TPAG[forma] ?? "99") === "99" ? "Outros" : undefined,
        a_prazo: forma === "a_receber",
        parcelas: [],
      },
      informacoes: informacoes.join(" "),
    },
  };
}
