import { describe, expect, it } from "vitest";
import { crc32, deflateSync } from "node:zlib";
import { strFromU8, unzipSync } from "fflate";
import { dimensoesImagem } from "@/lib/imagens";
import { docxDocumento } from "@/lib/advocacia/docx";
import { pdfDocumento } from "@/lib/advocacia/pdf";
import { prepararTimbre } from "@/lib/advocacia/timbre";
import { conferirMargens } from "@/lib/advocacia/timbre-regras";

/** PNG de uma cor só (papel timbrado de teste). */
function png(largura: number, altura: number): Uint8Array {
  const bloco = (tipo: string, dados: Buffer) => {
    const t = Buffer.concat([Buffer.from(tipo), dados]);
    const tam = Buffer.alloc(4);
    tam.writeUInt32BE(dados.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(t));
    return Buffer.concat([tam, t, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0);
  ihdr.writeUInt32BE(altura, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const linha = Buffer.concat([Buffer.from([0]), Buffer.alloc(largura * 3, 0x55)]);
  const img = deflateSync(Buffer.concat(Array.from({ length: altura }, () => linha)));
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloco("IHDR", ihdr), bloco("IDAT", img), bloco("IEND", Buffer.alloc(0))]));
}

const ESCRITORIO = { nome: "Nome Do Timbre Padrao", documento: null, registro_oab: null, endereco: "Endereco Do Rodape Padrao", telefone: null, email: null, logo: null };
const CONTEUDO = "# PETIÇÃO DE TESTE\n\nTexto do documento de teste no papel timbrado do escritório.";

async function textoDoPdf(pdf: Buffer) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: true });
  return text.replace(/\s+/g, " ");
}

describe("papel timbrado do escritório", () => {
  it("imagem A4 vira a folha de 200 dpi em JPEG", async () => {
    const r = await prepararTimbre(png(827, 1170));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.origem).toBe("imagem");
    expect(dimensoesImagem(new Uint8Array(r.imagem))).toEqual({ largura: 1654, altura: 2339 });
  });

  it("PDF A4 (como o Word salva) vira a mesma folha", async () => {
    const { arquivo } = await pdfDocumento({ titulo: "Papel", conteudo: "Papel em branco", rascunho: false, escritorio: ESCRITORIO });
    const r = await prepararTimbre(new Uint8Array(arquivo));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.origem).toBe("pdf");
  });

  it("recusa o que não é folha A4, imagem pequena demais e outros formatos", async () => {
    const largo = await prepararTimbre(png(900, 220));
    expect(largo.ok ? "" : largo.erro).toContain("A4");
    const pequena = await prepararTimbre(png(400, 566));
    expect(pequena.ok ? "" : pequena.erro).toContain("pequena demais");
    const texto = await prepararTimbre(new TextEncoder().encode("não é imagem"));
    expect(texto.ok ? "" : texto.erro).toContain("PDF ou uma imagem");
  });

  it("margens: limites e espaço para o texto", () => {
    expect(conferirMargens({ sup: 45, inf: 30, esq: 25, dir: 20 })).toBeNull();
    expect(conferirMargens({ sup: 5, inf: 30, esq: 25, dir: 20 })).toContain("de cima");
    expect(conferirMargens({ sup: 100, inf: 100.5, esq: 25, dir: 20 })).toContain("de baixo");
    expect(conferirMargens({ sup: 45, inf: 30, esq: 60, dir: 60.5 })).toContain("da direita");
    expect(conferirMargens({ sup: 45, inf: 30, esq: Number.NaN, dir: 20 })).toContain("da esquerda");
  });

  it("PDF e Word saem no papel do escritório, sem o timbre padrão, com as margens dele", async () => {
    const r = await prepararTimbre(png(827, 1170));
    if (!r.ok) throw new Error(r.erro);
    const escritorio = { ...ESCRITORIO, timbre: { imagem: `data:image/jpeg;base64,${r.imagem.toString("base64")}`, margens: { sup: 45, inf: 30, esq: 25, dir: 20 } } };
    const pdf = await pdfDocumento({ titulo: "Teste", conteudo: CONTEUDO, rascunho: false, escritorio });
    const texto = await textoDoPdf(pdf.arquivo);
    expect(texto).toContain("PETIÇÃO DE TESTE");
    expect(texto).not.toContain("Nome Do Timbre Padrao");
    expect(texto).not.toContain("Endereco Do Rodape Padrao");

    const partes = unzipSync(new Uint8Array(docxDocumento({ titulo: "Teste", conteudo: CONTEUDO, rascunho: true, escritorio }).arquivo));
    expect(Object.keys(partes)).toContain("word/media/timbre.jpeg");
    const cabecalho = strFromU8(partes["word/header1.xml"]);
    expect(cabecalho).toContain('behindDoc="1"');
    expect(cabecalho).toContain("RASCUNHO");
    expect(cabecalho).not.toContain("Nome Do Timbre Padrao");
    expect(strFromU8(partes["word/_rels/header1.xml.rels"])).toContain("media/timbre.jpeg");
    // 4,5 cm em cima, 3 cm embaixo, 2,5 cm à esquerda e 2 cm à direita
    expect(strFromU8(partes["word/document.xml"])).toContain('<w:pgMar w:top="2551" w:right="1134" w:bottom="1701" w:left="1417"');
  });

  it("sem papel enviado, continua o timbre padrão", async () => {
    const texto = await textoDoPdf((await pdfDocumento({ titulo: "Teste", conteudo: CONTEUDO, rascunho: false, escritorio: ESCRITORIO })).arquivo);
    expect(texto).toContain("Nome Do Timbre Padrao");
    const partes = unzipSync(new Uint8Array(docxDocumento({ titulo: "Teste", conteudo: CONTEUDO, rascunho: false, escritorio: ESCRITORIO }).arquivo));
    expect(Object.keys(partes)).not.toContain("word/media/timbre.jpeg");
  });
});
