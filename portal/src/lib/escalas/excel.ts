import ExcelJS from "exceljs";
import { siglasDosTurnos } from "@/components/escalas/codigos";
import { conferirEscala } from "./conferencia";
import { duracaoTrabalho, formatarHoras } from "./horas";
import { MODELO_POR_CHAVE } from "./modelos";
import type { EntradaImpressao } from "./impressao";
import { mesPorExtenso } from "./impressao";
import { DIAS_CURTOS, DIAS_SEMANA, diasDoMes, isoData } from "./tipos";

/**
 * Planilha da escala do mês: a grade com as cores dos turnos e os totais de
 * cada pessoa, os horários dos turnos e uma lista dia a dia (boa para filtrar
 * ou mandar ao escritório).
 */

const CORES = ["FFD7EFE0", "FFFDE6C0", "FFDBE7FB", "FFF3DCEF", "FFFBE0D8", "FFE2F0C8", "FFD6EFEE", "FFECE2F7", "FFF6EFC4"];
const AUSENCIAS: Record<string, { sigla: string; nome: string; cor: string }> = {
  F: { sigla: "F", nome: "Folga", cor: "FFECECEC" },
  FE: { sigla: "FÉ", nome: "Férias", cor: "FFE0EBFA" },
  AF: { sigla: "AF", nome: "Afastamento", cor: "FFFBE3C4" },
};
const VERDE = "FF14532D";
const BEGE = "FFF7F5F0";
const DESTAQUE = "FFE7E2D8";
const borda: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCFC8BB" } },
  bottom: { style: "thin", color: { argb: "FFCFC8BB" } },
  left: { style: "thin", color: { argb: "FFCFC8BB" } },
  right: { style: "thin", color: { argb: "FFCFC8BB" } },
};
const preencher = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

export async function planilhaEscala(e: EntradaImpressao): Promise<Buffer> {
  const dias = diasDoMes(e.competencia);
  const conf = conferirEscala(e.config, e.competencia, e.grade, e.historico ?? {});
  const resumo = new Map(conf.resumo.map((r) => [r.pessoaId, r]));
  const siglas = siglasDosTurnos(e.config.turnos);
  const feriados = new Map(e.config.feriados.map((f) => [f.data, f.nome]));
  const corTurno = (id: string) => CORES[Math.max(0, e.config.turnos.findIndex((t) => t.id === id)) % CORES.length];
  const sigla = (c: string | undefined) => (!c ? "" : (AUSENCIAS[c]?.sigla ?? siglas.get(c) ?? c));
  const cor = (c: string | undefined) => (!c ? undefined : (AUSENCIAS[c]?.cor ?? corTurno(c)));
  const mes = mesPorExtenso(e.competencia);

  const wb = new ExcelJS.Workbook();
  wb.creator = e.empresa.nome;
  wb.created = new Date(e.geradoEm);

  // ------------------------------------------------------------ escala do mês
  const ws = wb.addWorksheet("Escala do mês", { pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const totalColunas = 3 + dias.length + 3;
  ws.addRow([`Escala de trabalho — ${mes}`]).font = { bold: true, size: 14, color: { argb: VERDE } };
  ws.addRow([`${e.empresa.nome} · ${e.empresa.documento}`]).font = { size: 10 };
  ws.addRow([e.nome]).font = { size: 10, italic: true };
  const leg = ws.addRow([
    [...e.config.turnos.map((t) => `${sigla(t.id)} = ${t.nome} (${t.inicio} às ${t.fim}, ${formatarHoras(duracaoTrabalho(t))})`), ...Object.values(AUSENCIAS).map((a) => `${a.sigla} = ${a.nome}`)].join("   ·   "),
  ]);
  leg.font = { size: 9 };
  ws.addRow([]);
  const cab = ws.addRow(["Funcionário", "Cargo", "Escala", ...dias.map((d) => `${d.getUTCDate()}\n${feriados.has(isoData(d)) ? "FER" : DIAS_CURTOS[d.getUTCDay()]}`), "Dias trab.", "Folgas", "Horas no mês"]);
  cab.height = 30;
  cab.eachCell((c, n) => {
    const d = dias[n - 4];
    const destaque = d && (d.getUTCDay() === 0 || feriados.has(isoData(d)));
    c.font = { bold: true, size: 9 };
    c.alignment = { horizontal: n <= 3 ? "left" : "center", vertical: "middle", wrapText: true };
    c.fill = preencher(destaque ? DESTAQUE : BEGE);
    c.border = borda;
  });
  for (const p of e.config.pessoas) {
    const cods = e.grade[p.id] ?? [];
    const r = resumo.get(p.id);
    const linha = ws.addRow([
      p.nome,
      p.cargo ?? "",
      MODELO_POR_CHAVE[p.modelo]?.nome ?? p.modelo,
      ...dias.map((_, i) => sigla(cods[i])),
      r?.diasTrabalhados ?? 0,
      r?.folgas ?? 0,
      formatarHoras(r?.minutosMes ?? 0),
    ]);
    linha.eachCell((c, n) => {
      c.border = borda;
      if (n > 3 && n <= 3 + dias.length) {
        const codigo = cods[n - 4];
        const fundo = cor(codigo);
        if (fundo) c.fill = preencher(fundo);
        c.alignment = { horizontal: "center" };
        c.font = { bold: codigo !== "F", color: { argb: codigo === "F" ? "FF777777" : "FF111111" } };
      } else if (n > 3) c.alignment = { horizontal: "center" };
    });
    linha.getCell(1).font = { bold: true };
  }
  for (const k of e.config.cobertura) {
    const nome = e.config.turnos.find((t) => t.id === k.turno)?.nome ?? k.turno;
    const linha = ws.addRow([
      `${nome}: escalados / mínimo`,
      "",
      "",
      ...dias.map((_, i) => {
        const c = conf.cobertura.find((x) => x.turno === k.turno && x.dia === i + 1);
        return c && c.minimo ? `${c.escalados}/${c.minimo}` : "";
      }),
    ]);
    linha.font = { size: 8, color: { argb: "FF555555" } };
    linha.eachCell((c, n) => n > 3 && (c.alignment = { horizontal: "center" }));
  }
  ws.addRow([]);
  ws.addRow([`Feriados do mês: ${e.config.feriados.map((f) => `${f.data.slice(8, 10)}/${f.data.slice(5, 7)} ${f.nome}`).join(" · ") || "nenhum"}`]).font = { size: 9 };
  ws.addRow([`Conferência das regras da CLT feita pelo portal: ${conf.erros} erro(s) e ${conf.alertas} alerta(s).`]).font = { size: 9 };
  ws.getColumn(1).width = 28;
  ws.getColumn(2).width = 18;
  ws.getColumn(3).width = 10;
  for (let i = 4; i <= 3 + dias.length; i++) ws.getColumn(i).width = 4.6;
  for (let i = 4 + dias.length; i <= totalColunas; i++) ws.getColumn(i).width = 10;
  ws.views = [{ state: "frozen", xSplit: 1, ySplit: 6 }];

  // ------------------------------------------------------------ horários
  const wt = wb.addWorksheet("Horários dos turnos");
  const ct = wt.addRow(["Sigla", "Turno", "Início", "Fim", "Intervalo", "Horas de trabalho"]);
  ct.eachCell((c) => {
    c.font = { bold: true };
    c.fill = preencher(BEGE);
    c.border = borda;
  });
  for (const t of e.config.turnos) {
    const linha = wt.addRow([sigla(t.id), t.nome, t.inicio, t.fim, t.intervaloMin ? formatarHoras(t.intervaloMin) : "sem intervalo", formatarHoras(duracaoTrabalho(t))]);
    linha.getCell(1).fill = preencher(corTurno(t.id));
    linha.eachCell((c) => (c.border = borda));
  }
  for (const a of Object.values(AUSENCIAS)) {
    const linha = wt.addRow([a.sigla, a.nome]);
    linha.getCell(1).fill = preencher(a.cor);
    linha.eachCell((c) => (c.border = borda));
  }
  [8, 22, 10, 10, 14, 18].forEach((l, i) => (wt.getColumn(i + 1).width = l));

  // ------------------------------------------------------------ dia a dia
  const wd = wb.addWorksheet("Dia a dia");
  const cd = wd.addRow(["Data", "Dia da semana", "Feriado", "Funcionário", "Cargo", "Turno", "Início", "Fim"]);
  cd.eachCell((c) => {
    c.font = { bold: true };
    c.fill = preencher(BEGE);
    c.border = borda;
  });
  dias.forEach((d, i) => {
    for (const p of e.config.pessoas) {
      const codigo = (e.grade[p.id] ?? [])[i];
      if (!codigo) continue;
      const t = e.config.turnos.find((x) => x.id === codigo);
      wd.addRow([
        new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12)),
        DIAS_SEMANA[d.getUTCDay()],
        feriados.get(isoData(d)) ?? "",
        p.nome,
        p.cargo ?? "",
        t ? t.nome : (AUSENCIAS[codigo]?.nome ?? codigo),
        t?.inicio ?? "",
        t?.fim ?? "",
      ]);
    }
  });
  wd.getColumn(1).numFmt = "dd/mm/yyyy";
  [12, 14, 18, 28, 18, 16, 8, 8].forEach((l, i) => (wd.getColumn(i + 1).width = l));
  wd.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 8 } };
  wd.views = [{ state: "frozen", ySplit: 1 }];

  return Buffer.from(await wb.xlsx.writeBuffer());
}
