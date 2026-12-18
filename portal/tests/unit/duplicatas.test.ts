import { describe, expect, it } from "vitest";
import { duplicatasDaVenda, enderecoEmLinha, temPrazo, textoAceite, totalAPrazo, type PagamentoVenda } from "@/lib/gestao/duplicatas";

const pix: PagamentoVenda = { id: "1", forma: "pix", valor: 50, parcelas: 1, primeiro_vencimento: null, intervalo_dias: null };
const prazo3: PagamentoVenda = { id: "2", forma: "a_prazo", valor: 100, parcelas: 3, primeiro_vencimento: "2027-01-10", intervalo_dias: 30 };

describe("duplicatas da venda a prazo", () => {
  it("só a venda com parte a prazo tem termo e duplicatas", () => {
    expect(temPrazo([pix])).toBe(false);
    expect(temPrazo([pix, prazo3])).toBe(true);
    expect(duplicatasDaVenda(10, [pix])).toEqual([]);
  });

  it("uma duplicata por parcela, numerada pela venda, com a última levando os centavos", () => {
    const d = duplicatasDaVenda(125, [pix, prazo3]);
    expect(d.map((x) => x.numero)).toEqual(["125/1", "125/2", "125/3"]);
    expect(d.map((x) => x.valor.toFixed(2))).toEqual(["33.33", "33.33", "33.34"]);
    expect(d.map((x) => x.vencimento)).toEqual(["2027-01-10", "2027-02-09", "2027-03-11"]);
    expect(d[0]).toMatchObject({ ordem: 1, total: 3 });
    expect(d[2].extenso).toBe("trinta e três reais e trinta e quatro centavos");
  });

  it("soma da fatura a prazo ignora as outras formas", () => {
    expect(totalAPrazo([pix, prazo3]).toFixed(2)).toBe("100.00");
  });

  it("monta o endereço só com o que existe", () => {
    expect(enderecoEmLinha({ logradouro: "Rua A", numero: "10", bairro: "Centro", cidade: "Palmas", uf: "TO", cep: "77000000" })).toBe(
      "Rua A, 10 · Centro · Palmas/TO · CEP 77.000-000",
    );
    expect(enderecoEmLinha({ logradouro: null, cidade: "Palmas", uf: "TO" })).toBe("Palmas/TO");
  });

  it("o aceite traz a cláusula à ordem e a praça de pagamento", () => {
    const t = textoAceite("MADEIRAS LTDA", "Palmas/TO");
    expect(t).toContain("ou à sua ordem");
    expect(t).toContain("na praça de Palmas/TO");
    expect(t).toContain("MADEIRAS LTDA");
  });
});
