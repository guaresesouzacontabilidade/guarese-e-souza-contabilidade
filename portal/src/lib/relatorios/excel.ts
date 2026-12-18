import "server-only";
import ExcelJS from "exceljs";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";
import { dimensoesImagem } from "@/lib/imagens";
import { LOGO_ESCRITORIO_PNG } from "@/lib/marca/logo-png";
import type { ImagemEmbutida } from "@/lib/marca/logos-relatorio";
import type { ResultadoDre } from "./dre";
import { GRUPOS_FLUXO, type Projecao, type ResultadoFluxo } from "./fluxo";
import type { Indicador } from "./indicadores";
import { rotuloMesCurto } from "./periodo";

/** Planilhas dos relatórios (valores como números, formato de moeda brasileiro). */
export const MOEDA = '"R$" #,##0.00;[Red]-"R$" #,##0.00;"—"';
const MARROM = "FF4A2C1D";
const BEGE = "FFF1E8DC";

export interface InfoPlanilha {
  titulo: string;
  empresa: string;
  periodo: string;
  situacao: string;
  geradoEm: string;
  /** Logos do topo: a do escritório (sem ela, a logomarca oficial) e a do cliente. */
  logos?: { escritorio: ImagemEmbutida | null; cliente: ImagemEmbutida | null };
  /**
   * De quem é a planilha. "empresa" (padrão): feita na empresa do cliente — só a
   * logo dela, sem a do escritório. "escritorio": planilha do escritório — a logo
   * do escritório à esquerda e a do cliente à direita.
   */
  marca?: "empresa" | "escritorio";
}

/** Coloca a imagem no tamanho máximo da caixa, sem distorcer. */
function encaixar(dados: string, caixa: { largura: number; altura: number }) {
  const bytes = Buffer.from(dados.slice(dados.indexOf(",") + 1), "base64");
  const d = dimensoesImagem(bytes);
  if (!d || !d.largura || !d.altura) return null;
  const escala = Math.min(caixa.largura / d.largura, caixa.altura / d.altura);
  return {
    extensao: (dados.startsWith("data:image/png") ? "png" : "jpeg") as "png" | "jpeg",
    largura: Math.round(d.largura * escala),
    altura: Math.round(d.altura * escala),
  };
}

/** Linha 1 da planilha: a logo da empresa (planilha da empresa) ou a do escritório e a do cliente (planilha do escritório). */
function logosNoTopo(ws: ExcelJS.Worksheet, info: InfoPlanilha, colunas: number) {
  const imagens: { dados: string; coluna: number }[] = [];
  if (info.marca === "escritorio") {
    imagens.push({ dados: info.logos?.escritorio?.dados ?? LOGO_ESCRITORIO_PNG, coluna: 0 });
    if (info.logos?.cliente) imagens.push({ dados: info.logos.cliente.dados, coluna: Math.max(1, colunas - 1) });
  } else if (info.logos?.cliente) {
    imagens.push({ dados: info.logos.cliente.dados, coluna: 0 });
  }
  ws.getRow(1).height = imagens.length ? 36 : 6;
  for (const img of imagens) {
    const e = encaixar(img.dados, { largura: 170, altura: 42 });
    if (!e) continue;
    const id = ws.workbook.addImage({ base64: img.dados, extension: e.extensao });
    ws.addImage(id, { tl: { col: img.coluna, row: 0.1 }, ext: { width: e.largura, height: e.altura } });
  }
}

/** Nova planilha; o autor é quem fez o documento (a empresa ou o escritório). */
export function novaPasta(autor?: string) {
  const wb = new ExcelJS.Workbook();
  if (autor) wb.creator = autor;
  wb.created = new Date();
  return wb;
}

export function cabecalhoPlanilha(ws: ExcelJS.Worksheet, info: InfoPlanilha, colunas: string[], larguras: number[]) {
  ws.addRow([]);
  logosNoTopo(ws, info, colunas.length);
  ws.addRow([info.titulo]).font = { bold: true, size: 14, color: { argb: MARROM } };
  ws.addRow([`${info.empresa} — ${info.periodo}`]).font = { size: 10 };
  ws.addRow([`${info.situacao} · gerado em ${info.geradoEm}`]).font = { size: 9, italic: true, color: { argb: "FF6B625B" } };
  ws.addRow([]);
  const r = ws.addRow(colunas);
  r.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: MARROM } };
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  r.getCell(1).alignment = { horizontal: "left", vertical: "middle" };
  larguras.forEach((l, i) => (ws.getColumn(i + 1).width = l));
  ws.views = [{ state: "frozen", xSplit: 1, ySplit: 6 }];
}

const num = (v: string | number | null | undefined) => dec(v ?? 0).toNumber();

export function planilhaDre(wb: ExcelJS.Workbook, info: InfoPlanilha, dre: ResultadoDre) {
  const ws = wb.addWorksheet("Resultado (DRE)");
  const varios = dre.meses.length > 1;
  cabecalhoPlanilha(ws, info, ["Descrição", ...(varios ? dre.meses.map(rotuloMesCurto) : []), "Total", "% da receita"], [52, ...(varios ? dre.meses.map(() => 15) : []), 16, 12]);
  for (const l of dre.linhas) {
    const divisao = l.divisao
      ? dec(l.divisao.periodo).isZero()
        ? " (todo de vendas antigas)"
        : ` (vendas do período ${formatarMoeda(l.divisao.periodo)} · vendas antigas ${formatarMoeda(l.divisao.antigas)})`
      : "";
    const r = ws.addRow([
      `${l.nivel === 2 ? "        ↳ " : l.nivel === 1 ? "    " : ""}${l.rotulo}${divisao}`,
      ...(varios ? dre.meses.map((m) => num(l.valores[m])) : []),
      num(l.total),
      l.percentual === null ? null : l.percentual / 100,
    ]);
    r.eachCell((c, i) => {
      if (i > 1 && i < r.cellCount) c.numFmt = MOEDA;
      if (i === r.cellCount) c.numFmt = "0.0%";
    });
    if (l.tipo === "forma") r.font = { italic: true, color: { argb: "FF5F6B63" } };
    else if (l.tipo !== "categoria") r.font = { bold: true };
    if (l.tipo === "total") r.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BEGE } }));
  }
  ws.addRow([]);
  ws.addRow([
    dre.regime === "competencia"
      ? "Pela competência. Juros, multas, descontos e taxas de pagamentos entram no mês do pagamento."
      : "Regime de caixa: o que foi recebido e pago no período, na data do pagamento; vendas a prazo e contas em aberto entram quando forem pagas.",
  ]).font = { italic: true, size: 9 };

  const antigas = dre.recebimentosAntigos ?? [];
  if (antigas.length) {
    const va = wb.addWorksheet("Vendas antigas recebidas");
    cabecalhoPlanilha(va, info, ["Recebido em", "Venda", "Cliente", "Vencimento", "Forma", "Valor"], [14, 44, 30, 14, 24, 15]);
    for (const a of antigas) {
      const r = va.addRow([formatarData(a.data), a.descricao, a.cliente ?? "", a.vencimento ? formatarData(a.vencimento) : "", a.forma, num(a.valor)]);
      r.getCell(6).numFmt = MOEDA;
    }
    const t = va.addRow(["Total", "", "", "", "", num(antigas.reduce((s, a) => s.plus(dec(a.valor)), dec(0)).toFixed(2))]);
    t.font = { bold: true };
    t.getCell(6).numFmt = MOEDA;
  }
  return ws;
}

export function planilhaFluxo(wb: ExcelJS.Workbook, info: InfoPlanilha, fluxo: ResultadoFluxo) {
  const ws = wb.addWorksheet("Fluxo de caixa");
  cabecalhoPlanilha(ws, info, ["Movimento", ...fluxo.meses.map((m) => rotuloMesCurto(m.mes))], [46, ...fluxo.meses.map(() => 15)]);
  const linha = (rotulo: string, valores: (string | number)[], negrito = false) => {
    const r = ws.addRow([rotulo, ...valores.map(num)]);
    r.eachCell((c, i) => i > 1 && (c.numFmt = MOEDA));
    if (negrito) r.font = { bold: true };
  };
  linha("Saldo no início", fluxo.meses.map((m) => m.saldoInicial), true);
  for (const g of Object.keys(GRUPOS_FLUXO)) {
    if (!fluxo.meses.some((m) => m.porGrupo[g])) continue;
    if (fluxo.meses.some((m) => !dec(m.porGrupo[g]?.entradas ?? 0).isZero())) linha(`${GRUPOS_FLUXO[g]} — entradas`, fluxo.meses.map((m) => m.porGrupo[g]?.entradas ?? 0));
    if (fluxo.meses.some((m) => !dec(m.porGrupo[g]?.saidas ?? 0).isZero()))
      linha(`${GRUPOS_FLUXO[g]} — saídas`, fluxo.meses.map((m) => dec(m.porGrupo[g]?.saidas ?? 0).negated().toFixed(2)));
  }
  if (fluxo.meses.some((m) => !dec(m.abertura).isZero())) linha("Saldo inicial de contas cadastradas", fluxo.meses.map((m) => m.abertura));
  linha("Saldo no fim", fluxo.meses.map((m) => m.saldoFinal), true);

  const cat = wb.addWorksheet("Fluxo por categoria");
  cabecalhoPlanilha(cat, info, ["Categoria", "Grupo", "Entradas", "Saídas"], [40, 34, 16, 16]);
  for (const c of fluxo.porCategoria) {
    const r = cat.addRow([c.categoria, GRUPOS_FLUXO[c.grupo] ?? c.grupo, num(c.entradas), num(c.saidas)]);
    r.getCell(3).numFmt = MOEDA;
    r.getCell(4).numFmt = MOEDA;
  }
  return ws;
}

export function planilhaProjecao(
  wb: ExcelJS.Workbook,
  info: InfoPlanilha,
  p: Projecao,
  saldoHoje: string,
  linhas: { data: string; vencido: boolean; descricao: string; contraparte: string | null; entrada: number | string; saida: number | string }[],
) {
  const ws = wb.addWorksheet("Previsão de caixa");
  cabecalhoPlanilha(ws, info, ["Data", "Descrição", "Cliente/Fornecedor", "A receber", "A pagar", "Situação"], [14, 44, 30, 15, 15, 12]);
  let saldo = dec(saldoHoje);
  for (const l of [...linhas].sort((a, b) => a.data.localeCompare(b.data))) {
    saldo = saldo.plus(dec(l.entrada)).minus(dec(l.saida));
    const r = ws.addRow([new Date(`${l.data}T12:00:00Z`), l.descricao, l.contraparte ?? "", num(l.entrada), num(l.saida), l.vencido ? "Vencida" : ""]);
    r.getCell(1).numFmt = "dd/mm/yyyy";
    r.getCell(4).numFmt = MOEDA;
    r.getCell(5).numFmt = MOEDA;
  }
  ws.addRow([]);
  ws.addRow(["Saldo disponível hoje", null, null, num(saldoHoje)]).getCell(4).numFmt = MOEDA;
  for (const j of p.janelas) {
    const r = ws.addRow([`Saldo previsto em ${j.dias} dias`, null, null, num(j.saldo)]);
    r.getCell(4).numFmt = MOEDA;
    r.font = { bold: true };
  }
  return ws;
}

export function planilhaIndicadores(wb: ExcelJS.Workbook, info: InfoPlanilha, indicadores: Indicador[], resumo: string[]) {
  const ws = wb.addWorksheet("Indicadores");
  cabecalhoPlanilha(ws, info, ["Indicador", "Valor", "Situação", "O que significa"], [32, 22, 12, 90]);
  const rot = { bom: "Saudável", atencao: "Atenção", critico: "Crítico", sem_dados: "Sem dados" } as const;
  for (const i of indicadores) {
    const r = ws.addRow([i.titulo, i.valor, rot[i.status], `${i.explicacao}${i.detalhe ? ` (${i.detalhe})` : ""}`]);
    r.getCell(4).alignment = { wrapText: true, vertical: "top" };
  }
  ws.addRow([]);
  ws.addRow(["Resumo do período"]).font = { bold: true };
  for (const p of resumo) ws.addRow([p]).getCell(1).alignment = { wrapText: false };
  return ws;
}

export async function bufferPlanilha(wb: ExcelJS.Workbook) {
  return Buffer.from(await wb.xlsx.writeBuffer());
}
