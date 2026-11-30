import { describe, expect, it } from "vitest";
import { faltaReceber, lerNumero, parcelasPedido, somarDias, textoPedidoWhatsApp, totaisPedido } from "@/lib/gestao/compras";

describe("pedidos de compra: contas", () => {
  it("totaliza como o banco (cada item em centavos), com frete e desconto", () => {
    const t = totaisPedido(
      [
        { quantidade: "100", preco_unitario: "50,00" },
        { quantidade: "3", preco_unitario: "0,333" },
      ],
      "100,00",
      "50",
    );
    expect(t.produtos.toFixed(2)).toBe("5001.00");
    expect(t.total.toFixed(2)).toBe("5051.00");
  });

  it("lê quantidades no padrão brasileiro sem confundir decimal com milhar", () => {
    expect(lerNumero("2,125")?.toString()).toBe("2.125");
    expect(lerNumero("1.000")?.toString()).toBe("1000");
    expect(lerNumero("2.1250")?.toString()).toBe("2.125");
    expect(lerNumero("")).toBeNull();
  });

  it("divide as parcelas com a diferença dos centavos na última", () => {
    const p = parcelasPedido(lerNumero("100")!, 3, "2026-12-01", 30);
    expect(p.map((x) => x.valor.toFixed(2))).toEqual(["33.33", "33.33", "33.34"]);
    expect(p.map((x) => x.vencimento)).toEqual(["2026-12-01", "2026-12-31", "2027-01-30"]);
  });

  it("soma dias atravessando o mês", () => {
    expect(somarDias("2026-01-31", 1)).toBe("2026-02-01");
  });

  it("quanto falta receber nunca fica negativo", () => {
    expect(faltaReceber({ quantidade: "10", quantidade_recebida: "4" }).toString()).toBe("6");
    expect(faltaReceber({ quantidade: "10", quantidade_recebida: "12" }).toString()).toBe("0");
  });

  it("monta o texto do WhatsApp para o fornecedor", () => {
    const t = textoPedidoWhatsApp({
      empresa: "Madeireira Demo",
      numero: 7,
      fornecedor: "Serraria Boa Madeira",
      itens: [{ descricao: "Vigota 6 m", unidade: "UN", quantidade: 100, preco_unitario: 50 }],
      total: 5000,
      previsao_entrega: "2026-12-10",
      parcelas: 2,
      observacao: null,
    });
    expect(t).toContain("*Pedido de compra nº 7* — Madeireira Demo");
    expect(t).toContain("• 100 UN — Vigota 6 m");
    expect(t).toContain("em 2 parcelas");
    expect(t).toContain("Entrega combinada: 10/12/2026");
  });
});
