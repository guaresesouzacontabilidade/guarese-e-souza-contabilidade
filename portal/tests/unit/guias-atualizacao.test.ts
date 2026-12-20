import { describe, expect, it } from "vitest";
import { estimarAtualizacao, tipoDaGuia } from "@/lib/guias/atualizacao";

describe("tipoDaGuia", () => {
  it.each([
    ["DAS — Simples Nacional — 10/2026", "das"],
    ["DAS-MEI 11/2026", "das"],
    ["DARF — PIS/Pasep e Cofins — 10/2026", "darf"],
    ["DARF — Contribuições previdenciárias (DCTFWeb) — 11/2026", "darf"],
    ["FGTS — 11/2026", "fgts"],
    ["DAR-1 ICMS diferença de alíquota", "estadual"],
    ["ISS — Prefeitura de Porto Nacional", "municipal"],
    ["Guia avulsa", "outro"],
  ])("%s → %s", (titulo, tipo) => expect(tipoDaGuia(titulo)).toBe(tipo));
  it("usa o texto do arquivo quando o título não diz", () => expect(tipoDaGuia("Guia 10/2026", "Documento de Arrecadação do Simples Nacional")).toBe("das"));
});

describe("estimarAtualizacao (Lei 9.430/1996, art. 61)", () => {
  const selic = { "2026-11": "0.97", "2026-12": "0.95" };

  it("pago no mesmo mês do vencimento: só a multa de 0,33% ao dia", () => {
    const r = estimarAtualizacao({ titulo: "DAS — 10/2026", principal: 1000, vencimento: "2026-11-20", pagamento: "2026-11-30", selic });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.encargos.diasAtraso).toBe(10);
    expect(r.encargos.multaPercentual.toString()).toBe("3.3");
    expect(r.encargos.multa.toString()).toBe("33");
    expect(r.encargos.juros.toString()).toBe("0");
    expect(r.encargos.total.toString()).toBe("1033");
  });

  it("mês seguinte: SELIC dos meses do meio + 1%", () => {
    const r = estimarAtualizacao({ titulo: "DARF — PIS/Cofins", principal: "1215.80", vencimento: "2026-10-23", pagamento: "2026-12-20", selic });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.encargos.mesesSelic).toEqual(["2026-11"]);
    expect(r.encargos.jurosPercentual.toString()).toBe("1.97");
    expect(r.encargos.juros.toString()).toBe("23.95");
    // 58 dias × 0,33% = 19,14%
    expect(r.encargos.multaPercentual.toString()).toBe("19.14");
    expect(r.encargos.multa.toString()).toBe("232.7");
  });

  it("multa limitada a 20%", () => {
    const r = estimarAtualizacao({ titulo: "DAS", principal: 500, vencimento: "2026-09-20", pagamento: "2026-12-20", selic: { "2026-10": "1.07", "2026-11": "0.97" } });
    expect(r.ok && r.encargos.multaPercentual.toString()).toBe("20");
  });

  it("sem a SELIC de um mês necessário, não inventa", () => {
    const r = estimarAtualizacao({ titulo: "DAS", principal: 500, vencimento: "2026-09-20", pagamento: "2026-12-20", selic: { "2026-11": "0.97" } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain("10/2026");
  });

  it("FGTS, ICMS e ISS ficam com o escritório", () => {
    for (const titulo of ["FGTS — 11/2026", "ICMS DAR", "ISS municipal"]) {
      const r = estimarAtualizacao({ titulo, principal: 100, vencimento: "2026-11-20", pagamento: "2026-12-20", selic });
      expect(r.ok).toBe(false);
    }
  });
});
