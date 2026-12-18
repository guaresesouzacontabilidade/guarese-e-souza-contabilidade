import { NextResponse, type NextRequest } from "next/server";
import type { Content, TableCell } from "pdfmake/interfaces";
import { sessaoApi, obterEmpresasDoUsuario } from "@/lib/auth/sessao";
import { hojeLocal } from "@/lib/gestao/contexto";
import { FORMAS_PAGAMENTO } from "@/lib/gestao/rotulos";
import { consultaPeriodo, consultaVendas, lerFiltroVendas, pagamentosDaVenda, SITUACOES_VENDA, totaisPorForma, type FiltroVendas } from "@/lib/gestao/vendas-lista";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";
import { montarCabecalho, nomeArquivo } from "@/lib/relatorios/cabecalho";
import { COR, gerarPdf, tabela } from "@/lib/relatorios/pdf";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMITE = 5000;

/** Filtros escolhidos, em texto (subtítulo do PDF e cabeçalho da planilha). */
function descreverFiltro(f: FiltroVendas) {
  const partes = [`De ${formatarData(f.inicio)} a ${formatarData(f.fim)}`];
  if (f.forma) partes.push(`Forma de pagamento: ${FORMAS_PAGAMENTO[f.forma]}`);
  if (f.status) partes.push(`Situação: ${SITUACOES_VENDA[f.status]?.rotulo ?? f.status}`);
  if (f.busca) partes.push(`Busca: ${f.busca}`);
  return partes.join(" · ");
}

/**
 * Lista de vendas (ou orçamentos) em Excel ou PDF, com os mesmos filtros da tela.
 * O banco só entrega as vendas da empresa a quem tem acesso a ela.
 */
export async function GET(req: NextRequest) {
  const s = await sessaoApi();
  if (!s) return new NextResponse("Sessão expirada. Entre novamente.", { status: 401 });
  const sp = req.nextUrl.searchParams;
  const empresaId = sp.get("empresa") ?? "";
  const formato = sp.get("formato") === "pdf" ? "pdf" : "xlsx";
  if (!UUID.test(empresaId)) return new NextResponse("Empresa inválida.", { status: 400 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  if (!acesso || !acesso.permissoes.has("gestao.vender")) return new NextResponse("Acesso negado.", { status: 403 });

  const f = lerFiltroVendas(Object.fromEntries(sp.entries()), hojeLocal());
  const venda = f.tipo === "venda";
  const [lista, periodo] = await Promise.all([consultaVendas(s.supabase, empresaId, f).limit(LIMITE), venda ? consultaPeriodo(s.supabase, empresaId, f) : null]);
  if (lista.error || periodo?.error) {
    console.error("Falha ao carregar as vendas para baixar", lista.error ?? periodo?.error);
    return new NextResponse("Não foi possível carregar as vendas. Tente novamente.", { status: 500 });
  }
  const linhas = lista.data ?? [];
  const cortada = (lista.count ?? linhas.length) > linhas.length;
  const porForma = venda ? totaisPorForma(periodo?.data ?? [], f.forma) : [];
  const concluidas = linhas.filter((v) => v.status === "concluida");
  const totalListado = (venda ? concluidas : linhas).reduce((t, v) => t.plus(dec(v.total)), dec(0));
  // Com forma escolhida: quanto de cada venda foi pago nela (a venda dividida entra só com essa parte)
  const naForma = (v: (typeof linhas)[number]) => v.venda_pagamentos.filter((p) => p.forma === f.forma).reduce((t, p) => t.plus(dec(p.valor)), dec(0));
  const totalNaForma = f.forma ? concluidas.reduce((t, v) => t.plus(naForma(v)), dec(0)) : null;
  const rotuloForma = f.forma ? `Pago em ${FORMAS_PAGAMENTO[f.forma]}` : "";
  const empresaNome = acesso.nome_fantasia || acesso.razao_social;
  const titulo = venda ? "Vendas" : "Orçamentos";
  const filtroTexto = descreverFiltro(f);
  const nome = nomeArquivo([venda ? "vendas" : "orcamentos", empresaNome, f.forma ? FORMAS_PAGAMENTO[f.forma] : null, f.inicio, "a", f.fim], formato);
  const aviso = cortada ? `Mostrando as ${LIMITE} mais recentes de ${lista.count}. Diminua o período para ver todas.` : null;

  try {
    if (formato === "xlsx") {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = empresaNome;
      const moeda = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
      const cabecalho = (ws: import("exceljs").Worksheet, colunas: string[]) => {
        ws.addRow([`${titulo} — ${empresaNome}`]).font = { bold: true, size: 13 };
        ws.addRow([filtroTexto]).font = { color: { argb: "FF6B625B" } };
        if (aviso) ws.addRow([aviso]).font = { color: { argb: "FFA16207" }, bold: true };
        ws.addRow([]);
        const r = ws.addRow(colunas);
        r.font = { bold: true, color: { argb: "FFFFFFFF" } };
        r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4A2C1D" } };
        ws.views = [{ state: "frozen", ySplit: r.number }];
      };

      const ws = wb.addWorksheet(titulo);
      cabecalho(ws, ["Nº", "Data", "Cliente", venda ? "Pagamento" : "Validade", "Situação", "NF-e", "Total", ...(f.forma ? [rotuloForma] : [])]);
      for (const v of linhas) {
        ws.addRow([
          v.numero,
          new Date(`${v.data}T12:00:00Z`),
          v.cliente_nome ?? "Consumidor",
          venda ? pagamentosDaVenda(v.venda_pagamentos) : v.validade ? new Date(`${v.validade}T12:00:00Z`) : "",
          SITUACOES_VENDA[v.status]?.rotulo ?? v.status,
          v.nfe_emissao_id ? "Sim" : "",
          Number(v.total),
          ...(f.forma ? [naForma(v).toNumber()] : []),
        ]);
      }
      const total = ws.addRow(["", "", "", "", venda ? "Total das concluídas" : "Total", "", totalListado.toNumber(), ...(totalNaForma ? [totalNaForma.toNumber()] : [])]);
      total.font = { bold: true };
      ws.getColumn(2).numFmt = "dd/mm/yyyy";
      if (!venda) ws.getColumn(4).numFmt = "dd/mm/yyyy";
      ws.getColumn(7).numFmt = moeda;
      ws.getColumn(8).numFmt = moeda;
      ws.columns.forEach((c, i) => (c.width = [8, 12, 34, 26, 14, 6, 14, 16][i]));

      if (venda) {
        const pf = wb.addWorksheet("Por forma de pagamento");
        cabecalho(pf, ["Forma de pagamento", "Vendas", "Valor"]);
        for (const x of porForma) pf.addRow([FORMAS_PAGAMENTO[x.forma], x.vendas, x.valor.toNumber()]);
        pf.addRow(["Vendas concluídas no período. A venda paga em mais de uma forma aparece em cada uma delas."]).font = { italic: true, color: { argb: "FF6B625B" } };
        pf.getColumn(3).numFmt = moeda;
        pf.columns.forEach((c, i) => (c.width = [26, 10, 16][i]));
      }

      const buffer = await wb.xlsx.writeBuffer();
      return new NextResponse(buffer as ArrayBuffer, {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${nome}"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const cab = await montarCabecalho(s.supabase, empresaId, { titulo, subtitulo: filtroTexto, situacao: "documento", notaFinal: null });
    const conteudo: Content[] = [];
    if (venda && porForma.length) {
      const somaFormas = porForma.reduce((t, x) => t.plus(x.valor), dec(0));
      conteudo.push(
        { text: "Vendido por forma de pagamento", style: "secao" },
        tabela(
          ["Forma de pagamento", "Vendas", "Valor"],
          [
            ...porForma.map((x) => [
              { text: FORMAS_PAGAMENTO[x.forma], bold: x.forma === f.forma },
              { text: String(x.vendas), alignment: "right" },
              { text: formatarMoeda(x.valor), alignment: "right", noWrap: true },
            ] as TableCell[]),
            [{ text: "Total", bold: true }, { text: "" }, { text: formatarMoeda(somaFormas), alignment: "right", bold: true, noWrap: true }],
          ],
          ["*", 60, 90],
          { destaques: [porForma.length + 1] },
        ),
        { text: "Vendas concluídas no período. A venda paga em mais de uma forma aparece em cada uma delas.", style: "nota", margin: [0, 4, 0, 0] },
      );
    }
    conteudo.push({ text: `${titulo} (${lista.count ?? linhas.length})`, style: "secao" });
    if (aviso) conteudo.push({ text: aviso, color: COR.amarelo, bold: true, fontSize: 8, margin: [0, 0, 0, 4] });
    conteudo.push(
      tabela(
        ["Nº", "Data", "Cliente", venda ? "Pagamento" : "Validade", "Situação", "Total", ...(f.forma ? [rotuloForma] : [])],
        [
          ...linhas.map((v) => {
            const cancelada = v.status === "cancelada";
            return [
              { text: String(v.numero), bold: true },
              { text: formatarData(v.data), noWrap: true },
              { text: v.cliente_nome ?? "Consumidor" },
              { text: venda ? pagamentosDaVenda(v.venda_pagamentos) : formatarData(v.validade) },
              { text: `${SITUACOES_VENDA[v.status]?.rotulo ?? v.status}${v.nfe_emissao_id ? " · NF-e" : ""}`, color: cancelada ? COR.vermelho : undefined },
              { text: formatarMoeda(v.total), alignment: "right", noWrap: true, decoration: cancelada ? "lineThrough" : undefined },
              ...(f.forma ? [{ text: formatarMoeda(naForma(v)), alignment: "right", noWrap: true, decoration: cancelada ? "lineThrough" : undefined }] : []),
            ] as TableCell[];
          }),
          [
            { text: venda ? "Total das concluídas" : "Total", bold: true, colSpan: 5 },
            "",
            "",
            "",
            "",
            { text: formatarMoeda(totalListado), alignment: "right", bold: true, noWrap: true },
            ...(totalNaForma ? [{ text: formatarMoeda(totalNaForma), alignment: "right", bold: true, noWrap: true }] : []),
          ] as TableCell[],
        ],
        f.forma ? [30, 50, "*", 96, 66, 62, 66] : [34, 54, "*", 120, 70, 70],
        { esquerda: [1, 2, 3, 4], destaques: [linhas.length + 1], fontSize: 8 },
      ),
    );
    const pdf = await gerarPdf(cab, conteudo);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${nome}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("Falha ao gerar o arquivo das vendas", e);
    return new NextResponse("Não foi possível gerar o arquivo. Tente novamente.", { status: 500 });
  }
}
