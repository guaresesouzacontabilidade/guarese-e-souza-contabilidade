import Decimal from "decimal.js";
import { valorPorExtenso } from "@/lib/declaracoes/extenso";
import { formatarCep } from "@/lib/formatos";
import { parcelasDoPrazo } from "./rotulos";

/**
 * Venda a prazo: termo de confirmação de entrega e duplicatas.
 *
 * O termo de entrega assinado, junto com a duplicata, comprova a entrega e o
 * recebimento da mercadoria (Lei 5.474/1968, art. 15, II). A duplicata leva o
 * que o art. 2º, § 1º pede: número de ordem, fatura, vencimento, vendedor e
 * comprador, valor em algarismos e por extenso, praça de pagamento, cláusula
 * à ordem, aceite do comprador e assinatura do emitente.
 */

export const TITULO_TERMO_ENTREGA = "TERMO DE CONFIRMAÇÃO DE ENTREGA DE MERCADORIA";
export const TEXTO_CONFISSAO = "Reconheço a dívida acima e me comprometo a pagá-la nos vencimentos.";
export const TEXTO_RECEBIMENTO = "Pelo presente termo declaro que recebi a integralidade da mercadoria acima discriminada.";

export interface PagamentoVenda {
  id: string;
  forma: string;
  valor: Decimal.Value;
  parcelas: number;
  primeiro_vencimento: string | null;
  intervalo_dias: number | null;
}

export interface Duplicata {
  /** "125/2": número da venda (fatura) / número de ordem */
  numero: string;
  ordem: number;
  total: number;
  valor: Decimal;
  vencimento: string;
  extenso: string;
}

/** A venda tem parte a prazo (fiado/crediário) com vencimento? */
export function temPrazo(pagamentos: PagamentoVenda[]) {
  return pagamentos.some((p) => p.forma === "a_prazo" && p.primeiro_vencimento);
}

/** Uma duplicata por parcela a prazo, na mesma divisão das contas a receber. */
export function duplicatasDaVenda(numeroVenda: number, pagamentos: PagamentoVenda[]): Duplicata[] {
  const parcelas = pagamentos
    .filter((p) => p.forma === "a_prazo" && p.primeiro_vencimento)
    .flatMap((p) => parcelasDoPrazo(p.valor, Math.max(1, p.parcelas), p.primeiro_vencimento!, p.intervalo_dias ?? 30));
  return parcelas.map((x, i) => ({
    numero: `${numeroVenda}/${i + 1}`,
    ordem: i + 1,
    total: parcelas.length,
    valor: new Decimal(x.valor),
    vencimento: x.vencimento,
    extenso: valorPorExtenso(x.valor),
  }));
}

/** Soma das parcelas a prazo (o valor da fatura que vira duplicatas). */
export function totalAPrazo(pagamentos: PagamentoVenda[]) {
  return pagamentos.filter((p) => p.forma === "a_prazo" && p.primeiro_vencimento).reduce((s, p) => s.plus(p.valor), new Decimal(0));
}

export interface EnderecoPartes {
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  cep?: string | null;
}

/** "Rua X, 10, sala 2 · Centro · Palmas/TO · CEP 77000-000" (só o que existe). */
export function enderecoEmLinha(e: EnderecoPartes) {
  return [
    [e.logradouro, e.numero, e.complemento].filter((x) => x && String(x).trim()).join(", "),
    e.bairro,
    [e.cidade, e.uf].filter(Boolean).join("/"),
    e.cep ? `CEP ${formatarCep(e.cep)}` : null,
  ]
    .filter((x) => x && String(x).trim())
    .join(" · ");
}

/** Texto do aceite com a cláusula à ordem (art. 2º, § 1º, VII e VIII). */
export function textoAceite(vendedor: string, praca: string) {
  return `Reconheço(emos) a exatidão desta duplicata de venda mercantil, na importância acima, que pagarei(emos) a ${vendedor} ou à sua ordem, na praça de ${praca}, no vencimento indicado.`;
}
