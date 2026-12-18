import { Decimal, formatarMoeda, lerValorBR } from "@/lib/dinheiro";

/**
 * Desconto da venda e do orçamento em reais ou em porcentagem. O banco
 * sempre recebe o desconto em reais: a porcentagem é só uma forma de digitar,
 * calculada sobre o valor do item (quantidade × preço) ou sobre o total dos
 * produtos.
 */

export type ModoDesconto = "reais" | "pct";

export interface Desconto {
  modo: ModoDesconto;
  /** O que foi digitado (reais "12,50" ou porcentagem "10"). */
  texto: string;
}

export const SEM_DESCONTO: Desconto = { modo: "reais", texto: "" };

const zero = new Decimal(0);

function numero(texto: string) {
  return lerValorBR(texto.replace("%", "").trim()) ?? zero;
}

/** Desconto em reais (arredondado ao centavo). */
export function descontoEmReais(base: Decimal, d: Desconto): Decimal {
  const v = numero(d.texto);
  if (v.lte(0)) return zero;
  if (d.modo === "pct") return base.times(v).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/** Porcentagem que o desconto representa sobre a base (uma casa decimal na tela). */
export function percentualDoDesconto(base: Decimal, d: Desconto): Decimal | null {
  if (base.lte(0)) return null;
  const reais = descontoEmReais(base, d);
  return reais.gt(0) ? reais.div(base).times(100) : null;
}

/** Texto no formato da tela (vírgula, sem separador de milhar). */
function paraTela(v: Decimal, casas: number) {
  const s = v.toDecimalPlaces(casas, Decimal.ROUND_HALF_UP).toFixed(casas).replace(".", ",");
  return casas > 0 ? s.replace(/,?0+$/, "") || "0" : s;
}

/** Troca reais ↔ porcentagem mantendo o mesmo desconto. */
export function trocarModo(base: Decimal, d: Desconto, modo: ModoDesconto): Desconto {
  if (d.modo === modo) return d;
  const reais = descontoEmReais(base, d);
  if (reais.lte(0)) return { modo, texto: "" };
  if (modo === "reais") return { modo, texto: formatarMoeda(reais, { semSimbolo: true }) };
  return { modo, texto: base.gt(0) ? paraTela(reais.div(base).times(100), 2) : "" };
}

/** Ao digitar "10%" no campo em reais, passa para porcentagem. */
export function lerDigitado(atual: Desconto, texto: string): Desconto {
  if (/%\s*$/.test(texto)) return { modo: "pct", texto: texto.replace(/%\s*$/, "").trim() };
  return { ...atual, texto };
}

/** Aviso do campo: o equivalente no outro modo, ou o erro (passa de 100% ou do valor). */
export function resumoDesconto(base: Decimal, d: Desconto): { texto: string; erro: boolean } | null {
  const v = numero(d.texto);
  if (v.lte(0)) return null;
  if (d.modo === "pct" && v.gt(100)) return { texto: "máximo 100%", erro: true };
  const reais = descontoEmReais(base, d);
  if (base.gt(0) && reais.gt(base)) return { texto: "maior que o valor", erro: true };
  if (d.modo === "pct") return { texto: `= ${formatarMoeda(reais)}`, erro: false };
  const pct = percentualDoDesconto(base, d);
  return pct ? { texto: `= ${paraTela(pct, 1)}%`, erro: false } : null;
}

/** Desconto já em reais para o banco ("12,50"), ou vazio. */
export function descontoParaEnvio(base: Decimal, d: Desconto): string {
  const reais = descontoEmReais(base, d);
  return reais.gt(0) ? formatarMoeda(reais, { semSimbolo: true }) : "";
}
