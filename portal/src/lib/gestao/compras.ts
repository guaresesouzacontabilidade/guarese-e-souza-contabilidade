import Decimal from "decimal.js";
import { lerValorBR } from "@/lib/dinheiro";

/** Pedidos de compra da loja: situações, contas e textos (sem acesso ao banco). */

export type SituacaoPedidoCompra = "aguardando" | "aprovado" | "recebido_parcial" | "recebido" | "reprovado" | "cancelado";

export const SITUACOES_COMPRA: Record<SituacaoPedidoCompra, { rotulo: string; tom: "alerta" | "info" | "sucesso" | "perigo" | "neutro" }> = {
  aguardando: { rotulo: "Aguardando aprovação", tom: "alerta" },
  aprovado: { rotulo: "Aprovado — aguardando entrega", tom: "info" },
  recebido_parcial: { rotulo: "Recebido em parte", tom: "info" },
  recebido: { rotulo: "Recebido", tom: "sucesso" },
  reprovado: { rotulo: "Reprovado", tom: "perigo" },
  cancelado: { rotulo: "Cancelado", tom: "neutro" },
};

export interface ItemPedidoEntrada {
  produto_id: string;
  quantidade: string;
  preco_unitario: string;
}

/** Número digitado (1.234,5 ou 1234.5) → Decimal, ou null. */
export function lerNumero(v: string | number | null | undefined): Decimal | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? new Decimal(v) : null;
  return lerValorBR(v);
}

/** Totais do pedido como o banco calcula: cada item arredondado em centavos. */
export function totaisPedido(itens: { quantidade: string | number; preco_unitario: string | number }[], frete: string, desconto: string) {
  let produtos = new Decimal(0);
  for (const i of itens) {
    const q = lerNumero(i.quantidade);
    const p = lerNumero(i.preco_unitario);
    if (q && p) produtos = produtos.plus(q.times(p).toDecimalPlaces(2, Decimal.ROUND_HALF_UP));
  }
  const f = lerNumero(frete) ?? new Decimal(0);
  const d = lerNumero(desconto) ?? new Decimal(0);
  return { produtos, frete: f, desconto: d, total: produtos.minus(d).plus(f) };
}

/** Parcelas como o banco lança: iguais, com a diferença dos centavos na última. */
export function parcelasPedido(total: Decimal, parcelas: number, primeiroVencimento: string, intervaloDias: number) {
  const n = Math.max(1, Math.min(24, Math.trunc(parcelas) || 1));
  const base = total.dividedBy(n).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const lista: { numero: number; vencimento: string; valor: Decimal }[] = [];
  for (let i = 0; i < n; i++) {
    const valor = i < n - 1 ? base : total.minus(base.times(n - 1));
    lista.push({ numero: i + 1, vencimento: somarDias(primeiroVencimento, i * intervaloDias), valor });
  }
  return lista;
}

export function somarDias(data: string, dias: number) {
  const [a, m, d] = data.split("-").map(Number);
  if (!a || !m || !d) return data;
  const dt = new Date(Date.UTC(a, m - 1, d + dias));
  return dt.toISOString().slice(0, 10);
}

function qtd(v: string | number) {
  const d = new Decimal(v);
  return d.isInteger() ? d.toFixed(0) : d.toFixed(4).replace(/0+$/, "").replace(".", ",");
}

/** Texto do pedido para mandar ao fornecedor pelo WhatsApp. */
export function textoPedidoWhatsApp(p: {
  empresa: string;
  numero: number;
  fornecedor: string;
  itens: { descricao: string; unidade: string; quantidade: string | number; preco_unitario: string | number }[];
  total: string | number;
  previsao_entrega: string | null;
  parcelas: number;
  observacao: string | null;
}) {
  const real = (v: string | number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v));
  const linhas = [
    `*Pedido de compra nº ${p.numero}* — ${p.empresa}`,
    `Fornecedor: ${p.fornecedor}`,
    "",
    ...p.itens.map((i) => `• ${qtd(i.quantidade)} ${i.unidade} — ${i.descricao} — ${real(i.preco_unitario)} cada`),
    "",
    `Total: ${real(p.total)}${p.parcelas > 1 ? ` em ${p.parcelas} parcelas` : ""}`,
  ];
  if (p.previsao_entrega) linhas.push(`Entrega combinada: ${p.previsao_entrega.split("-").reverse().join("/")}`);
  if (p.observacao) linhas.push("", p.observacao);
  linhas.push("", "Por favor, confirme o recebimento deste pedido.");
  return linhas.join("\n");
}

/** Quanto falta receber de cada item (para sugerir no recebimento da nota). */
export function faltaReceber(item: { quantidade: string | number; quantidade_recebida: string | number }) {
  const f = new Decimal(item.quantidade).minus(new Decimal(item.quantidade_recebida));
  return f.isNegative() ? new Decimal(0) : f;
}
