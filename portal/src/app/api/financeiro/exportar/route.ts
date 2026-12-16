import { NextResponse, type NextRequest } from "next/server";
import type { Content, TableCell } from "pdfmake/interfaces";
import { sessaoApi, obterEmpresasDoUsuario } from "@/lib/auth/sessao";
import { hojeISO } from "@/lib/competencia";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";
import { montarCabecalho } from "@/lib/relatorios/cabecalho";
import { COR, gerarPdf, moeda, tabela } from "@/lib/relatorios/pdf";
import { buscarTudo } from "@/lib/supabase/paginar";
import { SITUACAO_LANCAMENTO } from "@/lib/rotulos";
import { aplicarFiltros, colunaData, lerFiltros, type FiltrosTitulos } from "@/lib/financeiro/filtros-titulos";

const UUID = /^[0-9a-f-]{36}$/i;

function csv(valor: unknown) {
  const t = valor === null || valor === undefined ? "" : String(valor);
  // Evita fórmulas maliciosas ao abrir no Excel (CSV injection)
  const seguro = /^[=+\-@\t\r]/.test(t) && !/^-?\d/.test(t) ? `'${t}` : t;
  return /[;"\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** Limite de linhas no PDF (para imprimir); mais que isso, use o Excel. */
const LIMITE_PDF = 2000;

const ROTULO_SITUACAO: Record<string, string> = {
  em_aberto: "em aberto",
  aberto: "em aberto (sem pagamento)",
  parcial: "pagas em parte",
  quitado: "liquidadas",
  cancelado: "canceladas",
  renegociado: "renegociadas",
  nao_canceladas: "todas (menos canceladas)",
  todos: "todas",
};
const ROTULO_PRAZO: Record<string, string> = {
  vencido: "vencidas",
  hoje: "que vencem hoje",
  proximos7: "dos próximos 7 dias",
  proximos30: "dos próximos 30 dias",
  a_vencer: "a vencer",
};

/** Filtros em texto, para o subtítulo do PDF. */
function descreverFiltros(f: FiltrosTitulos, nomes: { contraparte?: string; categoria?: string; centro?: string }) {
  const partes = [[ROTULO_SITUACAO[f.situacao] ?? "todas", f.prazo ? ROTULO_PRAZO[f.prazo] : null].filter(Boolean).join(", ")];
  if (f.inicio || f.fim) {
    const quando = f.por === "competencia" ? "competência" : "vencimento";
    partes.push(f.inicio && f.fim ? `${quando} de ${formatarData(f.inicio)} a ${formatarData(f.fim)}` : f.inicio ? `${quando} a partir de ${formatarData(f.inicio)}` : `${quando} até ${formatarData(f.fim)}`);
  }
  if (f.contraparte) partes.push(nomes.contraparte ?? "um cliente/fornecedor");
  if (f.categoria) partes.push(`categoria ${nomes.categoria ?? "escolhida"}`);
  if (f.centro) partes.push(`centro de custo ${nomes.centro ?? "escolhido"}`);
  if (f.aprovacao === "pendente") partes.push("aguardando aprovação");
  if (f.revisao === "sugerido") partes.push("a conferir");
  if (f.busca) partes.push(`busca "${f.busca}"`);
  return partes.join(" · ");
}

/** Exporta os lançamentos filtrados em XLSX, CSV ou PDF (para imprimir). */
export async function GET(req: NextRequest) {
  const s = await sessaoApi();
  if (!s) return new NextResponse("Sessão expirada.", { status: 401 });
  const sp = req.nextUrl.searchParams;
  const empresaId = sp.get("empresa") ?? "";
  if (!UUID.test(empresaId)) return new NextResponse("Empresa inválida.", { status: 400 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  if (!acesso || !acesso.permissoes.has("financeiro.ver")) return new NextResponse("Acesso negado.", { status: 403 });

  if (!acesso.permissoes.has("financeiro.exportar")) return new NextResponse("Seu acesso não inclui exportar o financeiro desta empresa.", { status: 403 });

  const hoje = hojeISO();
  // Os mesmos filtros da tela (situação, prazo, centro de custo, aprovação...)
  const f = lerFiltros(Object.fromEntries(sp.entries()));
  const coluna = colunaData(f);

  const linhas = await buscarTudo((de, ate) => {
    const q = s.supabase
      .from("lancamentos")
      .select(
        "tipo, descricao, data_competencia, data_vencimento, valor_previsto, valor_baixado, valor_realizado, data_ultimo_pagamento, situacao, status_revisao, aprovacao_status, numero_documento, observacoes, categoria:categorias_financeiras(codigo, nome), contraparte:contrapartes(nome, documento), centro:centros_custo(nome), projeto:projetos(nome)",
      )
      .eq("empresa_id", empresaId);
    return aplicarFiltros(q, f, hoje)
      .order(coluna, { ascending: f.ordem === "crescente" })
      .order("id")
      .range(de, ate);
  }, 50000);

  const cabecalho = [
    "Tipo", "Descrição", "Categoria", "Cliente/Fornecedor", "CPF/CNPJ", "Competência", "Vencimento", "Valor original", "Pago/recebido (principal)",
    "Saldo em aberto", "Movimentado (com juros/taxas)", "Último pagamento", "Situação", "Revisão", "Nº documento", "Centro de custo", "Projeto", "Observações",
  ];
  const dados = linhas.map((l) => {
    const cat = l.categoria as { codigo: string; nome: string } | null;
    const cp = l.contraparte as { nome: string; documento: string | null } | null;
    const atrasado = ["aberto", "parcial"].includes(l.situacao) && l.data_vencimento < hoje;
    return [
      l.tipo === "receber" ? "A receber" : "A pagar",
      l.descricao,
      cat ? `${cat.codigo} ${cat.nome}` : "",
      cp?.nome ?? "",
      cp?.documento ?? "",
      l.data_competencia,
      l.data_vencimento,
      dec(l.valor_previsto).toNumber(),
      dec(l.valor_baixado).toNumber(),
      ["aberto", "parcial"].includes(l.situacao) ? dec(l.valor_previsto).minus(dec(l.valor_baixado)).toNumber() : 0,
      dec(l.valor_realizado).toNumber(),
      l.data_ultimo_pagamento ?? "",
      [SITUACAO_LANCAMENTO[l.situacao]?.rotulo ?? l.situacao, atrasado ? "vencido" : null, l.aprovacao_status === "pendente" ? "aguardando aprovação" : null].filter(Boolean).join(" · "),
      l.status_revisao === "sugerido" ? "Sugerido (não revisado)" : "Confirmado",
      l.numero_documento ?? "",
      (l.centro as { nome: string } | null)?.nome ?? "",
      (l.projeto as { nome: string } | null)?.nome ?? "",
      l.observacoes ?? "",
    ];
  });
  if (sp.get("formato") === "pdf") {
    const pagar = f.tipo === "pagar";
    const receber = f.tipo === "receber";
    const titulo = pagar ? "Contas a pagar" : receber ? "Contas a receber" : "Contas a pagar e a receber";
    const primeira = linhas[0];
    const nomes = {
      contraparte: (primeira?.contraparte as { nome: string } | null)?.nome,
      categoria: (primeira?.categoria as { nome: string } | null)?.nome,
      centro: (primeira?.centro as { nome: string } | null)?.nome,
    };
    const lista = linhas.slice(0, LIMITE_PDF);
    let tValor = dec(0);
    let tPago = dec(0);
    let tSaldo = dec(0);
    let tVencido = dec(0);
    const corpo: TableCell[][] = lista.map((l) => {
      const cat = l.categoria as { codigo: string; nome: string } | null;
      const cp = l.contraparte as { nome: string } | null;
      const emAberto = ["aberto", "parcial"].includes(l.situacao);
      const saldo = emAberto ? dec(l.valor_previsto).minus(dec(l.valor_baixado)) : dec(0);
      const vencido = emAberto && l.data_vencimento < hoje;
      tValor = tValor.plus(dec(l.valor_previsto));
      tPago = tPago.plus(dec(l.valor_baixado));
      tSaldo = tSaldo.plus(saldo);
      if (vencido) tVencido = tVencido.plus(saldo);
      const detalhe = [cat?.nome, l.numero_documento ? `doc. ${l.numero_documento}` : null].filter(Boolean).join(" · ");
      return [
        { text: formatarData(l.data_vencimento), noWrap: true, color: vencido ? COR.vermelho : undefined, bold: vencido },
        { stack: [{ text: l.descricao }, ...(detalhe ? [{ text: detalhe, fontSize: 6.5, color: COR.cinza }] : [])] },
        { text: cp?.nome ?? "—" },
        moeda(l.valor_previsto),
        moeda(l.valor_baixado),
        { ...(moeda(saldo.toFixed(2)) as object), bold: emAberto } as TableCell,
        {
          text: [SITUACAO_LANCAMENTO[l.situacao]?.rotulo ?? l.situacao, vencido ? "vencido" : null, l.aprovacao_status === "pendente" ? "aguarda aprovação" : null].filter(Boolean).join(" · "),
          color: vencido ? COR.vermelho : COR.cinza,
          fontSize: 6.5,
        },
      ];
    });
    corpo.push([
      { text: "Total", bold: true },
      { text: `${lista.length} ${lista.length === 1 ? "conta" : "contas"}`, bold: true },
      { text: "" },
      { ...(moeda(tValor.toFixed(2)) as object), bold: true } as TableCell,
      { ...(moeda(tPago.toFixed(2)) as object), bold: true } as TableCell,
      { ...(moeda(tSaldo.toFixed(2)) as object), bold: true } as TableCell,
      { text: "" },
    ]);
    const blocos: Content[] = [
      {
        columns: [
          { width: "*", stack: [{ text: "Em aberto", style: "nota" }, { text: formatarMoeda(tSaldo), bold: true, fontSize: 12 }] },
          { width: "*", stack: [{ text: "Vencido", style: "nota" }, { text: formatarMoeda(tVencido), bold: true, fontSize: 12, color: tVencido.gt(0) ? COR.vermelho : undefined }] },
          { width: "*", stack: [{ text: pagar ? "Já pago" : receber ? "Já recebido" : "Pago/recebido", style: "nota" }, { text: formatarMoeda(tPago), bold: true, fontSize: 12 }] },
          { width: "*", stack: [{ text: "Contas", style: "nota" }, { text: String(lista.length), bold: true, fontSize: 12 }] },
        ],
        margin: [0, 0, 0, 10],
      },
      tabela(
        ["Vencimento", "Descrição", pagar ? "Fornecedor" : receber ? "Cliente" : "Cliente/Fornecedor", "Valor", pagar ? "Pago" : receber ? "Recebido" : "Pago/rec.", "Saldo", "Situação"],
        corpo,
        [48, "*", 100, 56, 56, 56, 58],
        { destaques: [corpo.length], fontSize: 7.5, esquerda: [1, 2, 6] },
      ),
    ];
    if (linhas.length > LIMITE_PDF) {
      blocos.push({ text: `Mostrando as primeiras ${LIMITE_PDF} de ${linhas.length} contas. Para a lista completa, use o Excel.`, style: "nota", margin: [0, 6, 0, 0] });
    }
    const cab = await montarCabecalho(s.supabase, empresaId, {
      titulo,
      subtitulo: `${descreverFiltros(f, nomes)} — posição em ${formatarData(hoje)}`,
      situacao: "documento",
    });
    const arquivo = await gerarPdf(cab, blocos);
    const nomePdf = `${pagar ? "contas-a-pagar" : receber ? "contas-a-receber" : "contas"}-${(acesso.nome_fantasia ?? acesso.razao_social).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").slice(0, 40)}-${hoje}.pdf`;
    return new NextResponse(new Uint8Array(arquivo), {
      headers: {
        "Content-Type": "application/pdf",
        // inline: abre no navegador, pronto para imprimir
        "Content-Disposition": `inline; filename="${nomePdf}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const nomeBase = `lancamentos-${(acesso.nome_fantasia ?? acesso.razao_social).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").slice(0, 40)}-${hoje}`;

  if (sp.get("formato") === "csv") {
    const conteudo = [cabecalho, ...dados]
      .map((l) => l.map((v) => (typeof v === "number" ? v.toFixed(2).replace(".", ",") : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v).split("-").reverse().join("/") : csv(v))).join(";"))
      .join("\r\n");
    return new NextResponse(`﻿${conteudo}`, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nomeBase}.csv"`, "Cache-Control": "no-store" },
    });
  }

  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = acesso.nome_fantasia ?? acesso.razao_social;
  const ws = wb.addWorksheet("Lançamentos", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(cabecalho);
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4A2C1D" } };
  for (const d of dados) {
    ws.addRow(d.map((v, i) => ([5, 6, 11].includes(i) && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : v)));
  }
  [5, 6, 11].forEach((c) => (ws.getColumn(c + 1).numFmt = "dd/mm/yyyy"));
  [7, 8, 9, 10].forEach((c) => (ws.getColumn(c + 1).numFmt = '"R$" #,##0.00;[Red]-"R$" #,##0.00'));
  ws.columns.forEach((c, i) => (c.width = [10, 40, 30, 30, 18, 12, 12, 14, 16, 14, 16, 14, 14, 18, 16, 18, 18, 30][i] ?? 15));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cabecalho.length } };
  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nomeBase}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
