import "server-only";
import type { Column, Content, TDocumentDefinitions } from "pdfmake/interfaces";
import { carregarPdfMake } from "@/lib/relatorios/pdf";
import { nomeArquivo } from "@/lib/relatorios/cabecalho";
import type { ImagemEmbutida } from "@/lib/marca/logos-relatorio";
import { formatarDocumento } from "@/lib/formatos";
import { lerDocumento, marcarPendencias, type Trecho } from "./formato";
import type { TimbreEscritorio } from "./timbre";
import { mmParaPontos } from "./timbre-regras";

/**
 * Documento do escritório de advocacia em PDF, sem a marca do escritório de
 * contabilidade: no papel timbrado que o escritório enviou (a folha inteira
 * no fundo, o texto dentro das margens dele) ou, sem papel enviado, no timbre
 * padrão (logo ou nome, CNPJ e registro na OAB no topo; endereço e contatos no
 * rodapé). Rascunho sai com a marca d'água "RASCUNHO"; pendências saem
 * destacadas em amarelo.
 */

export interface IdentidadeEscritorio {
  nome: string;
  documento: string | null;
  registro_oab: string | null;
  endereco: string | null;
  telefone: string | null;
  email: string | null;
  logo: ImagemEmbutida | null;
  /** Papel timbrado próprio (sem ele, o timbre padrão). */
  timbre?: TimbreEscritorio | null;
}

export interface DocumentoArquivo {
  titulo: string;
  conteudo: string;
  rascunho: boolean;
  escritorio: IdentidadeEscritorio;
}

const COR = { texto: "#1a1a1a", cinza: "#5f5f5f", linha: "#c9c9c9", pendencia: "#fff1a8" };
const MARGEM = { esquerda: 85, topo: 92, direita: 57, base: 62 };
const LARGURA = 595.28 - MARGEM.esquerda - MARGEM.direita;

/** Trechos com negrito e as pendências destacadas. */
function textos(ts: Trecho[]) {
  return ts.flatMap((t) =>
    marcarPendencias(t.texto).map((p) => ({ text: p.texto, bold: t.negrito, ...(p.pendencia ? { background: COR.pendencia } : {}) })),
  );
}

function linhas(ls: Trecho[][]) {
  return ls.flatMap((l, i) => (i ? [{ text: "\n" }, ...textos(l)] : textos(l)));
}

export function conteudoPdf(conteudo: string): Content[] {
  return lerDocumento(conteudo).map((b): Content => {
    switch (b.tipo) {
      case "titulo":
        return { text: textos(b.trechos.map((t) => ({ ...t, negrito: true }))), bold: true, fontSize: 13, alignment: "center", margin: [0, 10, 0, 12] };
      case "subtitulo":
        return { text: textos(b.trechos.map((t) => ({ ...t, negrito: true }))), bold: true, margin: [0, 10, 0, 6] };
      case "centro":
        return { text: linhas(b.linhas), alignment: "center", lineHeight: 1.25, margin: [0, 4, 0, 8] };
      case "item":
        return { columns: [{ width: 14, text: "•" }, { width: "*", text: textos(b.trechos), alignment: "justify" }], margin: [24, 0, 0, 6] };
      case "quebra":
        return { text: "", pageBreak: "after" };
      default:
        return { text: linhas(b.linhas), alignment: "justify", leadingIndent: 35, margin: [0, 0, 0, 9] };
    }
  });
}

function rodape(e: IdentidadeEscritorio): string {
  return [e.endereco, e.telefone ? `Tel. ${e.telefone}` : null, e.email].filter(Boolean).join(" · ");
}

export async function pdfDocumento(d: DocumentoArquivo): Promise<{ arquivo: Buffer; nome: string }> {
  const pm = await carregarPdfMake();
  const e = d.escritorio;
  const subtitulo = [e.documento ? `${e.documento.length === 11 ? "CPF" : "CNPJ"} ${formatarDocumento(e.documento)}` : null, e.registro_oab ? `Registro OAB ${e.registro_oab}` : null]
    .filter(Boolean)
    .join(" · ");
  const marca: Column = e.logo ? { width: "auto", stack: [{ image: e.logo.dados, fit: [140, 38] }] } : { width: "*", text: e.nome, bold: true, fontSize: 12, margin: [0, 8, 0, 0] };
  const identidade: Content[] = [];
  if (e.logo) identidade.push({ text: e.nome, bold: true, fontSize: 9 });
  if (subtitulo) identidade.push({ text: subtitulo, fontSize: 7.5, color: COR.cinza });
  const cabecalho: Content = {
    margin: [MARGEM.esquerda, 30, MARGEM.direita, 0],
    stack: [
      { columns: [marca, { width: e.logo ? "*" : "auto", alignment: "right", margin: [0, 6, 0, 0], stack: identidade }] },
      { canvas: [{ type: "line", x1: 0, y1: 0, x2: LARGURA, y2: 0, lineWidth: 0.6, lineColor: COR.linha }], margin: [0, 8, 0, 0] },
    ],
  };
  const t = e.timbre ?? null;
  const margens: [number, number, number, number] = t
    ? [mmParaPontos(t.margens.esq), mmParaPontos(t.margens.sup), mmParaPontos(t.margens.dir), mmParaPontos(t.margens.inf)]
    : [MARGEM.esquerda, MARGEM.topo, MARGEM.direita, MARGEM.base];
  // Papel do escritório: a folha inteira no fundo e só o número da página (se tiver mais de uma)
  const comTimbre: Partial<TDocumentDefinitions> = t
    ? {
        background: () => ({ image: t.imagem, width: 595.28, height: 841.89 }),
        footer: (pagina: number, total: number) =>
          total > 1 ? { text: `${pagina}/${total}`, alignment: "right", fontSize: 7, color: COR.cinza, margin: [margens[0], 6, margens[2], 0] } : { text: "" },
      }
    : {};
  const doc: TDocumentDefinitions = {
    pageSize: "A4",
    pageMargins: margens,
    info: { title: `${d.titulo} — ${e.nome}`, author: e.nome, creator: e.nome },
    ...(d.rascunho ? { watermark: { text: "RASCUNHO", color: "#b91c1c", opacity: 0.07, bold: true } } : {}),
    header: () => (t ? { text: "" } : cabecalho),
    footer: (pagina: number, total: number) => ({
      margin: [MARGEM.esquerda, 16, MARGEM.direita, 0],
      stack: [
        { canvas: [{ type: "line", x1: 0, y1: 0, x2: LARGURA, y2: 0, lineWidth: 0.4, lineColor: COR.linha }] },
        {
          margin: [0, 5, 0, 0],
          columns: [
            { text: rodape(e), fontSize: 7, color: COR.cinza },
            ...(total > 1 ? [{ text: `${pagina}/${total}`, alignment: "right", fontSize: 7, color: COR.cinza, width: 40 } as Content] : []),
          ],
        },
      ],
    }),
    defaultStyle: { font: "Helvetica", fontSize: 11.5, lineHeight: 1.45, color: COR.texto },
    content: conteudoPdf(d.conteudo),
    ...comTimbre,
  };
  return { arquivo: await pm.createPdf(doc).getBuffer(), nome: nomeArquivo([d.titulo], "pdf") };
}
