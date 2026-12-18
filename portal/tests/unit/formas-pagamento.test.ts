import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/dinheiro";
import { resumoTaxas, taxaDoPagamento, type FormaPagamentoCaixa } from "@/lib/gestao/formas-pagamento";

const taxas = [
  { modalidade: "debito", parcelas_de: 1, parcelas_ate: 1, taxa_percentual: 1, tarifa_fixa: 0 },
  { modalidade: "credito_vista", parcelas_de: 1, parcelas_ate: 1, taxa_percentual: "3.00", tarifa_fixa: "0" },
  { modalidade: "credito_parcelado", parcelas_de: 2, parcelas_ate: 12, taxa_percentual: 7, tarifa_fixa: 0 },
  { modalidade: "credito_parcelado", parcelas_de: 2, parcelas_ate: 6, taxa_percentual: 5, tarifa_fixa: 0.5 },
  { modalidade: "pix", parcelas_de: 1, parcelas_ate: 1, taxa_percentual: 0.5, tarifa_fixa: 0 },
];
const forma = (tipo: FormaPagamentoCaixa["tipo"]) => ({ tipo, taxas });

describe("taxaDoPagamento", () => {
  it("usa a modalidade e as parcelas (a faixa mais estreita vence)", () => {
    expect(taxaDoPagamento(forma("cartao_debito"), 1, new Decimal(200)).toFixed(2)).toBe("2.00");
    expect(taxaDoPagamento(forma("cartao_credito"), 1, new Decimal(100)).toFixed(2)).toBe("3.00");
    expect(taxaDoPagamento(forma("cartao_credito"), 3, new Decimal(300)).toFixed(2)).toBe("15.50");
    expect(taxaDoPagamento(forma("cartao_credito"), 10, new Decimal(300)).toFixed(2)).toBe("21.00");
    expect(taxaDoPagamento(forma("pix"), 1, new Decimal(100)).toFixed(2)).toBe("0.50");
  });
  it("arredonda em centavos e nunca passa do valor", () => {
    expect(taxaDoPagamento(forma("cartao_credito"), 1, new Decimal("33.33")).toFixed(2)).toBe("1.00");
    expect(taxaDoPagamento({ tipo: "cartao_credito", taxas: [{ modalidade: "credito_vista", parcelas_de: 1, parcelas_ate: 1, taxa_percentual: 0, tarifa_fixa: 5 }] }, 1, new Decimal(2)).toFixed(2)).toBe("2.00");
  });
  it("sem taxa cadastrada para a modalidade, ou forma 'outro': zero", () => {
    expect(taxaDoPagamento(forma("cartao_credito"), 13, new Decimal(100)).toFixed(2)).toBe("0.00");
    expect(taxaDoPagamento(forma("outro"), 1, new Decimal(100)).toFixed(2)).toBe("0.00");
    expect(taxaDoPagamento(null, 1, new Decimal(100)).toFixed(2)).toBe("0.00");
  });
});

describe("resumoTaxas", () => {
  it("monta o texto das taxas", () => {
    expect(resumoTaxas(taxas.slice(0, 2))).toBe("Débito 1% · Crédito à vista 3%");
    expect(resumoTaxas([taxas[3]])).toBe("Crédito parcelado 2 a 6x 5% + R$ 0,50");
    expect(resumoTaxas([])).toBe("sem taxas cadastradas");
  });
});
