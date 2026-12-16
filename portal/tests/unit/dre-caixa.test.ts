import { describe, expect, it } from "vitest";
import { composicaoDespesas, montarDre, type LinhaDreBruta } from "@/lib/relatorios/dre";
import { linhasDoModelo, modeloPadrao } from "@/lib/relatorios/modelo-dre";

const bruta = (tipo: string, valor: number, cat: string, codigo: string, forma: string | null = null, antiga = false, mes = "2026-12-01"): LinhaDreBruta => ({
  mes,
  origem: "baixa",
  categoria_id: cat,
  categoria_codigo: codigo,
  categoria_nome: cat,
  tipo,
  valor,
  forma,
  antiga,
});

describe("DRE pelo regime de caixa", () => {
  const meses = ["2026-12-01"];
  const brutas = [
    // Vendas: PIX do período + PIX de vendas antigas, boleto só de vendas antigas, cartão
    bruta("receita_operacional", 44350.85, "vendas", "1.01", "pix"),
    bruta("receita_operacional", 19660, "vendas", "1.01", "pix", true),
    bruta("receita_operacional", 12878, "vendas", "1.01", "prazo", true),
    bruta("receita_operacional", 760, "vendas", "1.01", "prazo"),
    bruta("receita_operacional", 4337.9, "vendas", "1.01", "cartao_credito"),
    bruta("receita_operacional", 2850.88, "servicos", "1.02", "pix"),
    bruta("despesa_operacional", 1000, "aluguel", "4.04"),
  ];
  const dre = montarDre(brutas, meses);
  const formas = (cat: string) => dre.linhas.filter((l) => l.tipo === "forma" && l.categoria_id === cat);

  it("abre cada conta de receita pelas formas de recebimento, da maior para a menor", () => {
    expect(formas("vendas").map((l) => [l.rotulo, l.total])).toEqual([
      ["PIX", "64010.85"],
      ["Boleto e vendas a prazo", "13638.00"],
      ["Cartão de crédito", "4337.90"],
    ]);
    // As formas vêm logo depois da conta, um nível abaixo
    const i = dre.linhas.findIndex((l) => l.tipo === "categoria" && l.categoria_id === "vendas");
    expect(dre.linhas[i + 1]).toMatchObject({ tipo: "forma", nivel: 2, forma: "pix", chave: "receita_bruta:vendas:forma:pix" });
    expect(formas("servicos").map((l) => l.rotulo)).toEqual(["PIX"]);
  });

  it("mostra quanto é de vendas do período e quanto de vendas antigas", () => {
    expect(formas("vendas")[0].divisao).toEqual({ periodo: "44350.85", antigas: "19660.00" });
    expect(formas("vendas")[1].divisao).toEqual({ periodo: "760.00", antigas: "12878.00" });
    expect(formas("vendas")[2].divisao).toBeUndefined();
  });

  it("as formas não mudam os totais nem entram nas despesas", () => {
    expect(dre.totais.receita_bruta.total).toBe("84837.63");
    expect(dre.linhas.find((l) => l.tipo === "categoria" && l.categoria_id === "vendas")?.total).toBe("81986.75");
    expect(composicaoDespesas(dre).map((c) => c.nome)).toEqual(["aluguel"]);
    expect(dre.linhas.some((l) => l.tipo === "forma" && l.categoria_id === "aluguel")).toBe(false);
  });

  it("na competência (sem forma) não aparecem linhas de forma", () => {
    const competencia = montarDre(
      brutas.map((b) => ({ ...b, origem: "lancamento", forma: undefined, antiga: undefined })),
      meses,
    );
    expect(competencia.linhas.some((l) => l.tipo === "forma")).toBe(false);
    expect(competencia.totais.receita_bruta.total).toBe(dre.totais.receita_bruta.total);
  });

  it("o DRE personalizado também abre as receitas por forma", () => {
    const linhas = linhasDoModelo(brutas, meses, { linhas: modeloPadrao(), categorias: [] });
    const pix = linhas.find((l) => l.tipo === "forma" && l.categoria_id === "vendas" && l.forma === "pix");
    expect(pix).toMatchObject({ total: "64010.85", divisao: { periodo: "44350.85", antigas: "19660.00" } });
    expect(linhas.some((l) => l.tipo === "forma" && l.categoria_id === "aluguel")).toBe(false);
  });
});
