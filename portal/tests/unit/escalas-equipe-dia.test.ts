import { describe, expect, it } from "vitest";
import { configPadrao, type ConfigEscala } from "@/lib/escalas/tipos";
import { equipeDoDia, textoHora, trabalhandoAgora } from "@/lib/escalas/equipe-do-dia";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";

function pessoa(id: string, nome: string, turnos: string[]) {
  return { id, nome, cargo: null, jornadaSemanal: 44, naoTrabalha: [], domingoQuinzenal: false, menorIdade: false, modelo: "5x2" as const, turnos, diasTrabalho: [], folgasPreferidas: [], deslocamento: 0 };
}

function escala(): { config: ConfigEscala; grade: Record<string, string[]> } {
  const config = configPadrao();
  config.turnos = [
    { id: "T1", nome: "Manhã", inicio: "07:00", fim: "15:20", intervaloMin: 60 },
    { id: "T2", nome: "Noite", inicio: "22:00", fim: "06:00", intervaloMin: 60 },
  ];
  config.cobertura = [];
  config.pessoas = [pessoa(A, "Ana", ["T1"]), pessoa(B, "Bruno", ["T2"]), pessoa(C, "Carla", ["T1"])];
  const dias = (codigos: string[]) => [...codigos, ...Array(31 - codigos.length).fill("F")];
  return { config, grade: { [A]: dias(["T1", "T1", "F"]), [B]: dias(["T2", "F", "T2"]), [C]: dias(["FE", "AF", "T1"]) } };
}

describe("equipe do dia", () => {
  const e = escala();
  const lista = [{ nome: "Loja", competencia: "2026-12-01", status: "publicada", config: e.config, grade: e.grade }];

  it("separa quem trabalha, folga, férias e afastados", () => {
    const d1 = equipeDoDia(lista, "2026-12-01");
    expect(d1.trabalham.map((p) => p.nome)).toEqual(["Ana", "Bruno"]);
    expect(d1.ferias).toEqual(["Carla"]);
    const d2 = equipeDoDia(lista, "2026-12-02");
    expect(d2.folga).toEqual(["Bruno"]);
    expect(d2.afastados).toEqual(["Carla"]);
  });

  it("o turno da noite vai até a meia-noite e continua na madrugada seguinte", () => {
    const d1 = equipeDoDia(lista, "2026-12-01");
    const bruno = d1.trabalham.find((p) => p.nome === "Bruno")!;
    expect(bruno.inicio).toBe(22 * 60);
    expect(bruno.fim).toBe(30 * 60);
    expect(textoHora(bruno.fim)).toBe("06:00");
    const d2 = equipeDoDia(lista, "2026-12-02");
    const madrugada = d2.trabalham.find((p) => p.nome === "Bruno")!;
    expect(madrugada.desdeOntem).toBe(true);
    expect([madrugada.inicio, madrugada.fim]).toEqual([0, 360]);
    expect(trabalhandoAgora(d2, 5 * 60).map((p) => p.nome)).toEqual(["Bruno"]);
  });

  it("conta as pessoas por hora", () => {
    const d1 = equipeDoDia(lista, "2026-12-01");
    expect(d1.porHora[8]).toBe(1);
    expect(d1.porHora[23]).toBe(1);
    expect(d1.porHora[3]).toBe(0);
    expect(d1.porHora[15]).toBe(1);
    expect(d1.porHora[16]).toBe(0);
  });

  it("ignora escalas de outro mês", () => {
    expect(equipeDoDia(lista, "2027-01-01").trabalham).toHaveLength(0);
  });
});
