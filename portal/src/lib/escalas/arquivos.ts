import "server-only";
import { carregarPdfMake } from "@/lib/relatorios/pdf";
import { nomeArquivo } from "@/lib/relatorios/cabecalho";
import { planilhaEscala } from "./excel";
import { docImpressao, mesPorExtenso, type EntradaImpressao, type TipoImpressao } from "./impressao";

/** Arquivo da escala: os PDFs de impressão ou a planilha. */
export type FormatoEscala = TipoImpressao | "excel";

export const FORMATOS_ESCALA: readonly FormatoEscala[] = ["mes", "funcionarios", "semana", "excel"];

const NOMES: Record<FormatoEscala, string> = { mes: "escala", funcionarios: "escala-por-funcionario", semana: "quem-trabalha-na-semana", excel: "escala" };

export async function gerarArquivoEscala(formato: FormatoEscala, e: EntradaImpressao, pessoaId?: string) {
  const nome = nomeArquivo([NOMES[formato], e.nome, mesPorExtenso(e.competencia)], formato === "excel" ? "xlsx" : "pdf");
  if (formato === "excel") {
    return { arquivo: await planilhaEscala(e), nome, tipo: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
  }
  const pdfmake = await carregarPdfMake();
  const arquivo = await pdfmake.createPdf(docImpressao(formato, e, pessoaId)).getBuffer();
  return { arquivo, nome, tipo: "application/pdf" };
}
