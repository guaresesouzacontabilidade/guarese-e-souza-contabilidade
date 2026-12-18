import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { gerarArquivoEscala } from "@/lib/escalas/arquivos";
import { gerarGrade } from "@/lib/escalas/gerador";
import { nomesCurtos, quemNoDia, semanasDoMes, type EntradaImpressao } from "@/lib/escalas/impressao";
import { configPadrao, type ConfigEscala, type Pessoa } from "@/lib/escalas/tipos";

// Escala fictícia (só para os testes)
const NOMES = ["Ana Souza", "Bruno Lima", "Carla Mendes", "Diego Alves", "Elisa Prado", "Felipe Rocha", "Gabriela Nunes", "Hugo Martins"];

function pessoa(i: number, extra: Partial<Pessoa> = {}): Pessoa {
  return {
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    nome: NOMES[i % NOMES.length] + (i >= NOMES.length ? ` ${i}` : ""),
    cargo: "Atendente",
    jornadaSemanal: 44,
    naoTrabalha: [],
    domingoQuinzenal: false,
    menorIdade: false,
    modelo: "6x1",
    turnos: [i % 2 ? "T2" : "T1"],
    diasTrabalho: [],
    folgasPreferidas: [],
    deslocamento: i,
    ...extra,
  };
}

function entrada(qtd = 6): EntradaImpressao {
  const base = configPadrao();
  const config: ConfigEscala = {
    ...base,
    turnos: [
      { id: "T1", nome: "Manhã", inicio: "06:00", fim: "14:20", intervaloMin: 60 },
      { id: "T2", nome: "Tarde", inicio: "11:40", fim: "20:00", intervaloMin: 60 },
    ],
    funcionamento: Array.from({ length: 7 }, () => ({ aberto: true, inicio: "06:00", fim: "20:00" })),
    cobertura: [
      { turno: "T1", minimo: [1, 2, 2, 2, 2, 2, 2] },
      { turno: "T2", minimo: [1, 1, 1, 1, 1, 1, 1] },
    ],
    feriados: [{ data: "2026-12-25", nome: "Natal" }],
    pessoas: Array.from({ length: qtd }, (_, i) => pessoa(i)),
  };
  return {
    nome: "Loja — balcão",
    competencia: "2026-12-01",
    config,
    grade: gerarGrade(config, "2026-12-01"),
    empresa: { nome: "EMPRESA EXEMPLO LTDA", documento: "CNPJ 11.222.333/0001-81" },
    geradoEm: "2026-12-08T18:30:00.000Z",
  };
}

async function lerPdf(arquivo: Buffer) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const { text, totalPages } = await extractText(await getDocumentProxy(new Uint8Array(arquivo)), { mergePages: true });
  return { texto: text.replace(/\s+/g, " "), paginas: totalPages };
}

describe("partes da impressão", () => {
  it("nome curto no quadro da semana; repetido, o nome inteiro", () => {
    const curtos = nomesCurtos([
      { id: "a", nome: "Ana Souza" },
      { id: "b", nome: "Bruno" },
      { id: "c", nome: "Carla Mendes" },
      { id: "d", nome: "Carla Moura" },
      { id: "e", nome: "Diego Alves (DEMO)" },
    ]);
    expect([...curtos.values()]).toEqual(["Ana S.", "Bruno", "Carla Mendes", "Carla Moura", "Diego A."]);
  });

  it("semanas de segunda a domingo, com os dias de fora do mês vazios", () => {
    const semanas = semanasDoMes("2026-12-01");
    expect(semanas).toHaveLength(5);
    expect(semanas[0][0]).toBeNull();
    expect(semanas[0][1]?.getUTCDate()).toBe(1);
    expect(semanas[4].filter(Boolean)).toHaveLength(4);
  });

  it("quem trabalha no dia: cada pessoa aparece uma vez (num turno ou de folga)", () => {
    const e = entrada();
    for (let dia = 0; dia < 31; dia++) {
      const q = quemNoDia(e, dia);
      const total = [...q.porTurno.values()].reduce((s, l) => s + l.length, 0) + q.folga.length;
      expect(total).toBe(6);
    }
  });
});

describe("arquivos da escala", () => {
  it("escala do mês: uma folha com o mês inteiro, totais e assinatura", async () => {
    const r = await gerarArquivoEscala("mes", entrada());
    expect(r.nome).toBe("escala-loja-balcao-dezembro-de-2026.pdf");
    const { texto, paginas } = await lerPdf(r.arquivo);
    expect(paginas).toBe(1);
    expect(texto).toContain("ESCALA DE TRABALHO — DEZEMBRO DE 2026");
    expect(texto).toContain("Manhã: 06:00 às 14:20 (intervalo 1h) · 7h20 de trabalho");
    expect(texto).toMatch(/30 \S+ 31 \S+/);
    expect(texto).toContain("Horas no mês");
    expect(texto).toContain("Felipe Rocha");
    expect(texto).toContain("Responsável pela empresa");
    expect(texto).toContain("25/12 Natal");
  });

  it("muitos funcionários: continua na folha seguinte sem perder ninguém", async () => {
    const { texto, paginas } = await lerPdf((await gerarArquivoEscala("mes", entrada(40))).arquivo);
    expect(paginas).toBeGreaterThan(1);
    expect(texto).toContain("Hugo Martins 39");
  });

  it("uma folha por funcionário (ou só a de uma pessoa)", async () => {
    const e = entrada();
    const todos = await lerPdf((await gerarArquivoEscala("funcionarios", e)).arquivo);
    expect(todos.paginas).toBe(6);
    expect(todos.texto).toContain("ESCALA INDIVIDUAL — DEZEMBRO DE 2026");
    expect(todos.texto).toContain("Recebi a minha escala de trabalho deste mês.");
    const uma = await lerPdf((await gerarArquivoEscala("funcionarios", e, e.config.pessoas[2].id)).arquivo);
    expect(uma.paginas).toBe(1);
    expect(uma.texto).toContain("Carla Mendes");
    expect(uma.texto).not.toContain("Bruno Lima");
  });

  it("quem trabalha na semana: uma página por semana", async () => {
    const { texto, paginas } = await lerPdf((await gerarArquivoEscala("semana", entrada())).arquivo);
    expect(paginas).toBe(5);
    expect(texto).toContain("QUEM TRABALHA NA SEMANA — 01/12 a 06/12");
    expect(texto).toContain("De folga");
    expect(texto).toContain("Natal");
  });

  it("planilha: a grade com cores e totais, os horários e a lista dia a dia", async () => {
    const e = entrada();
    const r = await gerarArquivoEscala("excel", e);
    expect(r.nome).toBe("escala-loja-balcao-dezembro-de-2026.xlsx");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.arquivo as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Escala do mês", "Horários dos turnos", "Dia a dia"]);
    const ws = wb.getWorksheet("Escala do mês")!;
    const cab = ws.getRow(6);
    expect(cab.getCell(1).value).toBe("Funcionário");
    expect(String(cab.getCell(3 + 31).value)).toContain("31");
    expect(cab.getCell(3 + 31 + 3).value).toBe("Horas no mês");
    const ana = ws.getRow(7);
    expect(ana.getCell(1).value).toBe("Ana Souza");
    const codigos = Array.from({ length: 31 }, (_, i) => String(ana.getCell(4 + i).value));
    expect(codigos.every((c) => c === "M" || c === "F")).toBe(true);
    const folga = 4 + codigos.indexOf("F");
    expect((ana.getCell(folga).fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FFECECEC");
    expect(wb.getWorksheet("Dia a dia")!.rowCount).toBe(1 + 6 * 31);
  });
});
