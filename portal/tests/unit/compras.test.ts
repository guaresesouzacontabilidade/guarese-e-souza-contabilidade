import { describe, expect, it } from "vitest";
import {
  bitolaDaDescricao,
  faltaReceber,
  lerNumero,
  parcelasPedido,
  quantidadePelasMedidas,
  resumoMedidas,
  somarDias,
  textoMedidas,
  textoPedidoWhatsApp,
  totaisMedidas,
  totaisPedido,
} from "@/lib/gestao/compras";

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

describe("pedidos de compra: medidas da madeira", () => {
  // Primeira linha do romaneio (5 × 14 cm)
  const romaneio = [
    [2.5, 2], [3, 21], [3.5, 12], [4, 17], [4.5, 37], [5, 21], [5.5, 8], [6, 14], [6.5, 54], [7, 10], [7.5, 17], [8, 28], [10.5, 0],
  ].map(([comprimento_m, pecas]) => ({ comprimento_m, pecas }));

  it("soma peças, metros lineares e m³ como o romaneio", () => {
    const t = totaisMedidas(romaneio, 5, 14);
    expect(t.pecas).toBe(241);
    expect(t.metrosLineares.toFixed(1)).toBe("1350.0");
    expect(t.m3?.toFixed(3)).toBe("9.450");
    expect(resumoMedidas(t)).toBe("241 peças · 1.350,0 m lineares · 9,450 m³");
  });

  it("a quantidade do item segue a unidade do produto", () => {
    const t = totaisMedidas(romaneio, 5, 14);
    expect(quantidadePelasMedidas("M3", t)?.toFixed(4)).toBe("9.4500");
    expect(quantidadePelasMedidas("m³", t)?.toFixed(4)).toBe("9.4500");
    expect(quantidadePelasMedidas("M", t)?.toFixed(1)).toBe("1350.0");
    expect(quantidadePelasMedidas("UN", t)?.toNumber()).toBe(241);
    expect(quantidadePelasMedidas("M3", totaisMedidas(romaneio, null, null))).toBeNull();
  });

  it("lê a bitola no nome do produto", () => {
    expect(bitolaDaDescricao("VIGOTA QUARUBARANA MISTA 5x14 ERISMA")).toEqual({ espessura: 5, largura: 14 });
    expect(bitolaDaDescricao("RIPA ANGELIM VERMELHO 5x2,0")).toEqual({ espessura: 5, largura: 2 });
    expect(bitolaDaDescricao("RIPÃO ou CAIBRINHO 5X3 ANGELIM")).toEqual({ espessura: 5, largura: 3 });
    expect(bitolaDaDescricao("Vigota 5 × 14")).toEqual({ espessura: 5, largura: 14 });
    expect(bitolaDaDescricao("Sarrafo 5cm Pinus")).toBeNull();
  });

  it("texto das medidas para o fornecedor", () => {
    expect(textoMedidas([{ comprimento_m: 3, pecas: 21 }, { comprimento_m: 2.5, pecas: 2 }, { comprimento_m: 4, pecas: 0 }])).toBe("2,50 m: 2 · 3,00 m: 21");
  });
});
