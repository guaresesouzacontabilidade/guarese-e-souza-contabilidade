import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/dinheiro";
import { descontoEmReais, descontoParaEnvio, lerDigitado, resumoDesconto, trocarModo, type Desconto } from "@/lib/gestao/desconto";

const d = (texto: string, modo: Desconto["modo"] = "reais"): Desconto => ({ modo, texto });
const base = new Decimal("249.90");

describe("desconto em reais ou em porcentagem", () => {
  it("calcula o desconto em reais (arredondado ao centavo)", () => {
    expect(descontoEmReais(base, d("10", "pct")).toFixed(2)).toBe("24.99");
    expect(descontoEmReais(base, d("7,5", "pct")).toFixed(2)).toBe("18.74");
    expect(descontoEmReais(base, d("12,50")).toFixed(2)).toBe("12.50");
    expect(descontoEmReais(base, d("")).toFixed(2)).toBe("0.00");
  });

  it("o banco recebe sempre em reais", () => {
    expect(descontoParaEnvio(new Decimal("1500"), d("5", "pct"))).toBe("75,00");
    expect(descontoParaEnvio(new Decimal("15000"), d("10", "pct"))).toBe("1.500,00");
    expect(descontoParaEnvio(base, d(""))).toBe("");
  });

  it("mostra o equivalente e avisa o desconto errado", () => {
    expect(resumoDesconto(base, d("10", "pct"))).toEqual({ texto: "= R$ 24,99", erro: false });
    expect(resumoDesconto(new Decimal("200"), d("30"))).toEqual({ texto: "= 15%", erro: false });
    expect(resumoDesconto(new Decimal("300"), d("10"))).toEqual({ texto: "= 3,3%", erro: false });
    expect(resumoDesconto(base, d("120", "pct"))).toEqual({ texto: "máximo 100%", erro: true });
    expect(resumoDesconto(new Decimal("50"), d("60"))).toEqual({ texto: "maior que o valor", erro: true });
    expect(resumoDesconto(base, d(""))).toBeNull();
  });

  it("trocar R$ ↔ % mantém o mesmo desconto", () => {
    expect(trocarModo(new Decimal("200"), d("30"), "pct")).toEqual(d("15", "pct"));
    expect(trocarModo(new Decimal("200"), d("15", "pct"), "reais")).toEqual(d("30,00"));
    expect(trocarModo(new Decimal("300"), d("10"), "pct")).toEqual(d("3,33", "pct"));
    expect(trocarModo(base, d(""), "pct")).toEqual(d("", "pct"));
  });

  it('digitar "10%" no campo em reais passa para porcentagem', () => {
    expect(lerDigitado(d(""), "10%")).toEqual(d("10", "pct"));
    expect(lerDigitado(d("", "pct"), "12,5")).toEqual(d("12,5", "pct"));
    expect(lerDigitado(d("5"), "5,5")).toEqual(d("5,5"));
  });
});
