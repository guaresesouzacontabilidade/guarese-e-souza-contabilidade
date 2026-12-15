import { describe, expect, it } from "vitest";
import { lerFiltroVendas, pagamentosDaVenda, parametrosDoFiltro, totaisPorForma } from "@/lib/gestao/vendas-lista";

describe("filtro da lista de vendas", () => {
  it("usa o mês corrente quando não vem período", () => {
    expect(lerFiltroVendas({}, "2026-12-15")).toEqual({ tipo: "venda", inicio: "2026-12-01", fim: "2026-12-15", status: "", busca: "", forma: null });
  });

  it("aceita só formas e situações conhecidas", () => {
    const f = lerFiltroVendas({ forma: "pix", status: "concluida", de: "2026-11-01", ate: "2026-11-30", q: " Maria " }, "2026-12-15");
    expect(f).toMatchObject({ forma: "pix", status: "concluida", inicio: "2026-11-01", fim: "2026-11-30", busca: "Maria" });
    expect(lerFiltroVendas({ forma: "boleto", status: "x" }, "2026-12-15")).toMatchObject({ forma: null, status: "" });
  });

  it("orçamento não tem filtro de forma de pagamento", () => {
    expect(lerFiltroVendas({ tipo: "orcamento", forma: "pix", status: "aberto" }, "2026-12-15")).toMatchObject({ tipo: "orcamento", forma: null, status: "aberto" });
  });

  it("repete o filtro nos links dos arquivos", () => {
    const f = lerFiltroVendas({ forma: "cartao_credito", de: "2026-12-01", ate: "2026-12-10" }, "2026-12-15");
    expect(parametrosDoFiltro(f)).toEqual({ tipo: null, de: "2026-12-01", ate: "2026-12-10", status: null, q: null, forma: "cartao_credito" });
  });
});

describe("totais por forma de pagamento", () => {
  const periodo = [
    { venda_pagamentos: [{ forma: "dinheiro", valor: 50 }] },
    { venda_pagamentos: [{ forma: "pix", valor: "30.10" }, { forma: "dinheiro", valor: 20 }] },
    { venda_pagamentos: [{ forma: "cartao_credito", valor: 100 }, { forma: "cartao_credito", valor: 0.5 }] },
  ];

  it("soma cada forma e conta a venda dividida em cada uma", () => {
    const t = totaisPorForma(periodo);
    expect(t.map((x) => [x.forma, x.vendas, x.valor.toFixed(2)])).toEqual([
      ["dinheiro", 2, "70.00"],
      ["pix", 1, "30.10"],
      ["cartao_credito", 1, "100.50"],
    ]);
  });

  it("mostra a forma escolhida mesmo sem venda", () => {
    expect(totaisPorForma(periodo, "a_prazo").map((x) => x.forma)).toContain("a_prazo");
  });

  it("mostra o nome da forma cadastrada quando há", () => {
    expect(pagamentosDaVenda([{ forma: "pix", forma_nome: "Pix Sicredi" }, { forma: "dinheiro" }, { forma: "dinheiro", forma_nome: null }])).toBe("Pix Sicredi + Dinheiro");
  });
});
