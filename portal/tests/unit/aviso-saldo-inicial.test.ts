import { describe, expect, it } from "vitest";
import { antesDoSaldoInicial } from "@/components/financeiro/aviso-saldo-inicial";

describe("aviso da data do saldo inicial", () => {
  const conta = { id: "c1", nome: "SÓCIOS", saldo_inicial_data: "2026-12-17" };

  it("avisa quando a data é a do saldo inicial ou anterior", () => {
    expect(antesDoSaldoInicial("2026-12-17", conta)).toBe(true);
    expect(antesDoSaldoInicial("2026-12-01", conta)).toBe(true);
  });

  it("não avisa depois da data do saldo, sem conta ou com data incompleta", () => {
    expect(antesDoSaldoInicial("2026-12-18", conta)).toBe(false);
    expect(antesDoSaldoInicial("2026-12-17", undefined)).toBe(false);
    expect(antesDoSaldoInicial("2026-12-17", { id: "c2", nome: "Caixa", saldo_inicial_data: null })).toBe(false);
    expect(antesDoSaldoInicial("", conta)).toBe(false);
    expect(antesDoSaldoInicial("2026-1", conta)).toBe(false);
  });
});
