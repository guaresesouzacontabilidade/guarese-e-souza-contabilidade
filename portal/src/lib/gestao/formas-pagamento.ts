import { Decimal } from "@/lib/dinheiro";

/** Tipos de forma de pagamento que a loja cadastra (o dinheiro e o "a prazo" são fixos do caixa). */
export type TipoFormaPagamento = "pix" | "cartao_debito" | "cartao_credito" | "outro";

export const TIPOS_FORMA_PAGAMENTO: Record<TipoFormaPagamento, string> = {
  pix: "Pix",
  cartao_debito: "Cartão de débito",
  cartao_credito: "Cartão de crédito",
  outro: "Outro (boleto, transferência, cheque...)",
};

export interface TaxaFormaPagamento {
  modalidade: string;
  parcelas_de: number;
  parcelas_ate: number;
  taxa_percentual: number | string;
  tarifa_fixa: number | string;
}

/** Forma de pagamento como o caixa recebe (com as taxas gerais da maquininha). */
export interface FormaPagamentoCaixa {
  id: string;
  nome: string;
  tipo: TipoFormaPagamento;
  ordem: number;
  taxas: TaxaFormaPagamento[];
}

const MODALIDADES: Record<string, string> = {
  debito: "Débito",
  credito_vista: "Crédito à vista",
  credito_parcelado: "Crédito parcelado",
  pix: "Pix",
  pre_pago: "Pré-pago",
  voucher: "Voucher",
  frota: "Frota",
  outros: "Outros",
};

export function rotuloModalidade(m: string) {
  return MODALIDADES[m] ?? m;
}

function modalidadeDo(tipo: TipoFormaPagamento, parcelas: number) {
  if (tipo === "cartao_debito") return "debito";
  if (tipo === "pix") return "pix";
  if (tipo === "cartao_credito") return parcelas <= 1 ? "credito_vista" : "credito_parcelado";
  return null;
}

/**
 * Taxa da maquininha para um pagamento (a mesma regra do banco): a linha da
 * modalidade (débito, crédito à vista, parcelado pelo número de parcelas, Pix)
 * com a faixa de parcelas mais estreita; taxa = valor × % + tarifa fixa,
 * arredondada em centavos e nunca maior que o próprio valor.
 */
export function taxaDoPagamento(forma: Pick<FormaPagamentoCaixa, "tipo" | "taxas"> | null | undefined, parcelas: number, valor: Decimal): Decimal {
  if (!forma || !valor.gt(0)) return new Decimal(0);
  const p = Math.max(1, Math.trunc(parcelas || 1));
  const modalidade = modalidadeDo(forma.tipo, p);
  if (!modalidade) return new Decimal(0);
  const linha = forma.taxas
    .filter((t) => t.modalidade === modalidade && p >= t.parcelas_de && p <= t.parcelas_ate)
    .sort((a, b) => a.parcelas_ate - a.parcelas_de - (b.parcelas_ate - b.parcelas_de) || Number(a.taxa_percentual) - Number(b.taxa_percentual))[0];
  if (!linha) return new Decimal(0);
  const taxa = valor.times(new Decimal(linha.taxa_percentual)).div(100).plus(new Decimal(linha.tarifa_fixa)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return Decimal.min(taxa, valor);
}

/** Resumo das taxas para mostrar no cadastro ("Débito 1% · Crédito à vista 3% · 2 a 6x 5% + R$ 0,50"). */
export function resumoTaxas(taxas: TaxaFormaPagamento[]): string {
  if (!taxas.length) return "sem taxas cadastradas";
  return taxas
    .map((t) => {
      const parcelas = t.modalidade === "credito_parcelado" ? ` ${t.parcelas_de}${t.parcelas_ate !== t.parcelas_de ? ` a ${t.parcelas_ate}` : ""}x` : "";
      const pct = `${String(Number(t.taxa_percentual)).replace(".", ",")}%`;
      const fixa = Number(t.tarifa_fixa) > 0 ? ` + R$ ${Number(t.tarifa_fixa).toFixed(2).replace(".", ",")}` : "";
      return `${rotuloModalidade(t.modalidade)}${parcelas} ${pct}${fixa}`;
    })
    .join(" · ");
}

/** Formas de pagamento como o banco devolve (formas_pagamento_caixa) → o formato do caixa. */
export function lerFormasCaixa(dados: unknown): FormaPagamentoCaixa[] {
  if (!Array.isArray(dados)) return [];
  return dados
    .filter((f) => f && typeof f.id === "string" && ["pix", "cartao_debito", "cartao_credito", "outro"].includes(f.tipo))
    .map((f) => ({ id: f.id, nome: String(f.nome), tipo: f.tipo, ordem: Number(f.ordem ?? 0), taxas: Array.isArray(f.taxas) ? f.taxas : [] }));
}
