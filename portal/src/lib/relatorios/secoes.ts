import "server-only";
import type { Content, TableCell } from "pdfmake/interfaces";
import type ExcelJS from "exceljs";
import { formatarData } from "@/lib/formatos";
import { MOEDA, cabecalhoPlanilha, type InfoPlanilha } from "./excel";
import { COR, moeda, tabela } from "./pdf";

/**
 * Relatórios em seções (resumo + tabela) que viram PDF para imprimir e Excel
 * com uma aba por seção. Usado pelos relatórios de bancos, da clínica e outros.
 */

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export type TipoColuna = "texto" | "data" | "moeda" | "numero";
export interface ColunaRelatorio {
  titulo: string;
  tipo: TipoColuna;
  /** Largura no PDF (pontos ou "*"); null: só no Excel (a folha em pé não comporta) */
  pdf: number | "*" | null;
  /** Largura no Excel (caracteres) */
  excel: number;
}
export type Celula = string | number | null;
export interface SecaoRelatorio {
  titulo: string;
  /** Nome curto da aba no Excel (até 31 letras) */
  aba?: string;
  nota?: string;
  resumo?: { rotulo: string; valor: string; tom?: "perigo" | "sucesso" | "alerta" }[];
  colunas: ColunaRelatorio[];
  linhas: Celula[][];
  total?: Celula[];
  vazio: string;
}

export const col = (titulo: string, tipo: TipoColuna, pdf: number | "*" | null, excel: number): ColunaRelatorio => ({ titulo, tipo, pdf, excel });

const TOM_PDF = { perigo: COR.vermelho, sucesso: COR.verde, alerta: COR.amarelo } as const;

function celulaPdf(v: Celula, tipo: TipoColuna): TableCell {
  if (v === null || v === "") return { text: tipo === "texto" ? "" : "—", alignment: tipo === "texto" ? "left" : "right", color: COR.cinza };
  if (tipo === "moeda") return moeda(typeof v === "number" ? v : Number(v), true);
  if (tipo === "data") return { text: typeof v === "string" && DATA.test(v) ? formatarData(v) : String(v), noWrap: true };
  if (tipo === "numero") return { text: String(v), alignment: "right" };
  return { text: String(v) };
}

/** Conteúdo do PDF (o cabeçalho com a logo e os dados da empresa vem de montarCabecalho). */
export function pdfSecoes(r: { secoes: SecaoRelatorio[] }): Content[] {
  const blocos: Content[] = [];
  r.secoes.forEach((s, i) => {
    blocos.push({ text: s.titulo, fontSize: 11, bold: true, color: COR.marrom, margin: [0, i ? 14 : 0, 0, 5], ...(i && r.secoes.length > 2 && s.linhas.length > 25 ? { pageBreak: "before" as const } : {}) });
    if (s.resumo?.length) {
      blocos.push({
        columns: s.resumo.map((x) => ({
          width: "*",
          stack: [
            { text: x.rotulo, style: "nota" },
            { text: x.valor, bold: true, fontSize: 11, color: x.tom ? TOM_PDF[x.tom] : undefined },
          ],
        })),
        columnGap: 8,
        margin: [0, 0, 0, 8],
      });
    }
    if (s.nota) blocos.push({ text: s.nota, style: "nota", margin: [0, 0, 0, 6] });
    if (!s.linhas.length) {
      blocos.push({ text: s.vazio, color: COR.cinza, fontSize: 8.5 });
      return;
    }
    // Só as colunas que cabem na folha em pé
    const visiveis = s.colunas.map((c, j) => ({ c, j })).filter((x) => x.c.pdf !== null);
    const corpo: TableCell[][] = s.linhas.map((l) => visiveis.map(({ c, j }) => celulaPdf(l[j], c.tipo)));
    if (s.total) corpo.push(visiveis.map(({ c, j }, k) => ({ ...(celulaPdf(s.total![j], k === 0 ? "texto" : c.tipo) as object), bold: true }) as TableCell));
    blocos.push(
      tabela(
        visiveis.map(({ c }) => c.titulo),
        corpo,
        visiveis.map(({ c }) => c.pdf as number | "*"),
        {
          fontSize: visiveis.length > 7 ? 6.8 : 7.5,
          esquerda: visiveis.map(({ c }, k) => (c.tipo === "texto" || c.tipo === "data" ? k : -1)).filter((k) => k >= 0),
          destaques: s.total ? [corpo.length] : [],
        },
      ),
    );
  });
  return blocos;
}

/** Uma aba por seção, com o resumo no topo e os filtros do Excel na tabela. */
export function planilhaSecoes(wb: ExcelJS.Workbook, info: InfoPlanilha, r: { secoes: SecaoRelatorio[] }) {
  const usados = new Set<string>();
  for (const s of r.secoes) {
    let nome = (s.aba ?? s.titulo).replace(/[\\/?*[\]:]/g, " ").slice(0, 28).trim() || "Relatório";
    while (usados.has(nome)) nome = `${nome.slice(0, 25)} ${usados.size + 1}`;
    usados.add(nome);
    const ws = wb.addWorksheet(nome);
    cabecalhoPlanilha(ws, { ...info, titulo: `${info.titulo} — ${s.titulo}` }, s.colunas.map((c) => c.titulo), s.colunas.map((c) => c.excel));
    const linhaCab = ws.rowCount;
    for (const l of s.linhas) {
      ws.addRow(l.map((v, j) => (v === null ? null : s.colunas[j].tipo === "data" && typeof v === "string" && DATA.test(v) ? new Date(`${v}T12:00:00Z`) : v)));
    }
    if (!s.linhas.length) ws.addRow([s.vazio]).font = { italic: true, color: { argb: "FF6B625B" } };
    if (s.total) {
      const t = ws.addRow(s.total.map((v) => v));
      t.font = { bold: true };
    }
    s.colunas.forEach((c, j) => {
      if (c.tipo === "moeda") ws.getColumn(j + 1).numFmt = MOEDA;
      if (c.tipo === "data") ws.getColumn(j + 1).numFmt = "dd/mm/yyyy";
      if (c.tipo === "texto") ws.getColumn(j + 1).alignment = { wrapText: true, vertical: "top" };
    });
    if (s.linhas.length) ws.autoFilter = { from: { row: linhaCab, column: 1 }, to: { row: linhaCab + s.linhas.length, column: s.colunas.length } };
    if (s.resumo?.length || s.nota) {
      ws.addRow([]);
      for (const x of s.resumo ?? []) {
        const rr = ws.addRow([x.rotulo, x.valor]);
        rr.getCell(1).font = { bold: true };
      }
      if (s.nota) ws.addRow([s.nota]).font = { italic: true, size: 9, color: { argb: "FF6B625B" } };
    }
  }
}
