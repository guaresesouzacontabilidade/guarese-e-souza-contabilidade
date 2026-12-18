import ExcelJS from "exceljs";
import { formatarDuracao, resumoTempos, rotuloNoPrazo, temposDaLinha, type GrupoTempos, type LinhaTempoVenda } from "./tempos-venda";

/**
 * Planilha do indicador das vendas com OS: uma linha por venda com os três
 * horários e as durações, e o resumo por forma de entrega e por vendedor.
 */

const VERDE = "FF07461F";
const borda: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCFD8D2" } },
  bottom: { style: "thin", color: { argb: "FFCFD8D2" } },
  left: { style: "thin", color: { argb: "FFCFD8D2" } },
  right: { style: "thin", color: { argb: "FFCFD8D2" } },
};

const fuso = (ts: string | null) => {
  if (!ts) return null;
  // Data e hora de Brasília/Tocantins (UTC−3) como data local do Excel
  const d = new Date(new Date(ts).getTime() - 3 * 3600_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()));
};

function cabecalho(ws: ExcelJS.Worksheet, linha: number) {
  const r = ws.getRow(linha);
  r.font = { bold: true, color: { argb: "FFFFFFFF" } };
  r.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERDE } };
    c.border = borda;
    c.alignment = { vertical: "middle", wrapText: true };
  });
  r.height = 30;
}

function grupo(ws: ExcelJS.Worksheet, titulo: string, nomeColuna: string, grupos: GrupoTempos[]) {
  ws.addRow([]);
  ws.addRow([titulo]).font = { bold: true, size: 12, color: { argb: VERDE } };
  ws.addRow([nomeColuna, "Vendas", "Entregues", "Média até a entrega", "Maior até a entrega", "Média do processo completo", "Meta", "Dentro da meta"]);
  cabecalho(ws, ws.rowCount);
  for (const g of grupos) {
    const r = ws.addRow([
      g.nome,
      g.vendas,
      g.entregues,
      formatarDuracao(g.entrega.media),
      formatarDuracao(g.entrega.maior),
      formatarDuracao(g.completo.media),
      g.meta ? formatarDuracao(g.meta) : "—",
      rotuloNoPrazo(g.noPrazo, g.comMeta),
    ]);
    r.eachCell((c) => (c.border = borda));
  }
}

export async function planilhaTemposVendas(linhas: LinhaTempoVenda[], titulo: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Portal";
  const r = resumoTempos(linhas);

  const resumo = wb.addWorksheet("Resumo");
  resumo.columns = [{ width: 30 }, { width: 10 }, { width: 11 }, { width: 18 }, { width: 18 }, { width: 22 }, { width: 12 }, { width: 18 }];
  resumo.addRow([titulo]).font = { bold: true, size: 14, color: { argb: VERDE } };
  resumo.addRow([`${r.vendas} venda(s) com OS · ${r.entregues} entregue(s) · ${r.emAberto} em aberto`]);
  resumo.addRow([]);
  resumo.addRow(["Indicador", "Média", "Maior"]);
  cabecalho(resumo, resumo.rowCount);
  for (const [rotulo, e] of [
    ["Atendimento (início da venda → venda finalizada)", r.atendimento],
    ["Até a entrega (venda finalizada → OS entregue)", r.entrega],
    ["Processo completo (início → OS entregue)", r.completo],
  ] as const) {
    resumo.addRow([rotulo, formatarDuracao(e.media), formatarDuracao(e.maior)]).eachCell((c) => (c.border = borda));
  }
  resumo.addRow(["Entregues dentro da meta", rotuloNoPrazo(r.noPrazo, r.comMeta)]).eachCell((c) => (c.border = borda));
  grupo(resumo, "Por forma de entrega", "Forma de entrega", r.porForma);
  grupo(resumo, "Por vendedor", "Vendedor", r.porVendedor);

  const ws = wb.addWorksheet("Vendas com OS");
  ws.columns = [
    { header: "Venda", key: "venda", width: 9 },
    { header: "OS", key: "os", width: 8 },
    { header: "Cliente", key: "cliente", width: 28 },
    { header: "Vendedor", key: "vendedor", width: 20 },
    { header: "Forma de entrega", key: "forma", width: 20 },
    { header: "Início da venda", key: "inicio", width: 17, style: { numFmt: "dd/mm/yyyy hh:mm" } },
    { header: "Venda finalizada (OS gerada)", key: "finalizada", width: 19, style: { numFmt: "dd/mm/yyyy hh:mm" } },
    { header: "OS finalizada (entregue)", key: "entregue", width: 19, style: { numFmt: "dd/mm/yyyy hh:mm" } },
    { header: "Atendimento (min)", key: "atendimento", width: 12 },
    { header: "Até a entrega (min)", key: "entrega", width: 12 },
    { header: "Processo completo (min)", key: "completo", width: 13 },
    { header: "Meta (min)", key: "meta", width: 10 },
    { header: "Dentro da meta", key: "noPrazo", width: 11 },
    { header: "Situação da OS", key: "etapa", width: 14 },
    { header: "Valor da venda", key: "valor", width: 13, style: { numFmt: '"R$" #,##0.00' } },
  ];
  cabecalho(ws, 1);
  for (const l of linhas) {
    const t = temposDaLinha(l);
    ws.addRow({
      venda: l.venda_numero,
      os: l.os_numero,
      cliente: l.cliente,
      vendedor: l.vendedor ?? "",
      forma: l.entrega_forma,
      inicio: fuso(l.iniciada_em),
      finalizada: fuso(l.finalizada_em),
      entregue: fuso(l.entregue_em),
      atendimento: t.atendimento ?? "",
      entrega: t.entrega ?? "",
      completo: t.completo ?? "",
      meta: l.meta_minutos ?? "",
      noPrazo: t.noPrazo === null ? "" : t.noPrazo ? "sim" : "não",
      etapa: l.etapa === "entregue" ? "Entregue" : "Em aberto",
      valor: Number(l.valor_venda) || 0,
    }).eachCell((c) => (c.border = borda));
  }
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 15 } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
