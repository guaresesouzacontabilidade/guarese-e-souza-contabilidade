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
  /** Lançado por medidas: as peças de cada comprimento (a quantidade sai delas no servidor). */
  medidas?: { comprimento_m: number; pecas: number }[] | null;
  espessura_cm?: string;
  largura_cm?: string;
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
  itens: { descricao: string; unidade: string; quantidade: string | number; preco_unitario: string | number; medidas?: string | null }[];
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
    ...p.itens.flatMap((i) => [
      `• ${qtd(i.quantidade)} ${i.unidade} — ${i.descricao} — ${real(i.preco_unitario)} cada`,
      ...(i.medidas ? [`   Medidas: ${i.medidas}`] : []),
    ]),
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

// ---------------------------------------------------------------- pedido por medidas (madeira)

/** Comprimentos (m) sugeridos quando o produto ainda não tem a sua grade. */
export const COMPRIMENTOS_PADRAO = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5];

export interface MedidaPedido {
  comprimento_m: number;
  pecas: number;
}

/** Bitola escrita no nome do produto ("VIGOTA 5x14", "RIPA 5x2,0", "PRANCHA 7X25") → espessura e largura em cm. */
export function bitolaDaDescricao(descricao: string): { espessura: number; largura: number } | null {
  const m = /(\d{1,3}(?:[.,]\d{1,2})?)\s*[xX×]\s*(\d{1,3}(?:[.,]\d{1,2})?)/.exec(descricao);
  if (!m) return null;
  const espessura = Number(m[1].replace(",", "."));
  const largura = Number(m[2].replace(",", "."));
  return espessura > 0 && largura > 0 && espessura <= 100 && largura <= 200 ? { espessura, largura } : null;
}

/** Como o banco: soma as peças de cada comprimento, os metros lineares (3 casas) e os m³ (4 casas, pela bitola). */
export function totaisMedidas(medidas: MedidaPedido[], espessuraCm: number | null, larguraCm: number | null) {
  let pecas = 0;
  let ml = new Decimal(0);
  for (const m of medidas) {
    if (!(m.pecas > 0)) continue;
    pecas += m.pecas;
    ml = ml.plus(new Decimal(m.comprimento_m).times(m.pecas));
  }
  const metrosLineares = ml.toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
  const m3 =
    espessuraCm && larguraCm ? new Decimal(espessuraCm).div(100).times(new Decimal(larguraCm).div(100)).times(ml).toDecimalPlaces(4, Decimal.ROUND_HALF_UP) : null;
  return { pecas, metrosLineares, m3 };
}

/** O que a quantidade do item conta, pela unidade do produto. */
export function medidaDaUnidade(unidade: string): "m3" | "metros" | "pecas" {
  const u = unidade.trim().toUpperCase().replace("³", "3");
  if (u === "M3") return "m3";
  if (u === "M" || u === "ML" || u === "MT" || u === "MTL") return "metros";
  return "pecas";
}

/** Quantidade do item lançado por medidas (null quando falta a bitola para os m³). */
export function quantidadePelasMedidas(unidade: string, t: ReturnType<typeof totaisMedidas>): Decimal | null {
  const tipo = medidaDaUnidade(unidade);
  if (tipo === "m3") return t.m3;
  if (tipo === "metros") return t.metrosLineares;
  return new Decimal(t.pecas);
}

function br(v: Decimal | number, casas: number) {
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }).format(Number(v));
}

/** "2,50 m: 2 · 3,00 m: 21" (só os comprimentos com peças). */
export function textoMedidas(medidas: MedidaPedido[]) {
  return medidas
    .filter((m) => m.pecas > 0)
    .sort((a, b) => a.comprimento_m - b.comprimento_m)
    .map((m) => `${br(m.comprimento_m, 2)} m: ${m.pecas}`)
    .join(" · ");
}

/** "241 peças · 1.350,0 m lineares · 9,450 m³" */
export function resumoMedidas(t: ReturnType<typeof totaisMedidas>) {
  const partes = [`${t.pecas} ${t.pecas === 1 ? "peça" : "peças"}`, `${br(t.metrosLineares, 1)} m lineares`];
  if (t.m3) partes.push(`${br(t.m3, 3)} m³`);
  return partes.join(" · ");
}
