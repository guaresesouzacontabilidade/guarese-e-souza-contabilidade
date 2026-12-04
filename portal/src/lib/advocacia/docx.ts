import "server-only";
import { strToU8, zipSync } from "fflate";
import { nomeArquivo } from "@/lib/relatorios/cabecalho";
import { formatarDocumento } from "@/lib/formatos";
import { lerDocumento, marcarPendencias, type Trecho } from "./formato";
import type { DocumentoArquivo } from "./pdf";

/**
 * Documento do escritório de advocacia em Word (.docx), para ajustar no
 * computador e protocolar: mesmo texto e timbre do PDF (logo ou nome no
 * cabeçalho, endereço no rodapé), Arial 12, parágrafos justificados com recuo,
 * espaçamento 1,5 e margens de 3 cm (esquerda e topo) e 2 cm. Montado direto
 * no formato aberto do Word (OOXML), sem programas externos.
 */

function xml(texto: string) {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function run(texto: string, opcoes: { negrito?: boolean; destaque?: boolean; tamanho?: number; cor?: string } = {}) {
  const props = [
    opcoes.negrito ? "<w:b/>" : "",
    opcoes.cor ? `<w:color w:val="${opcoes.cor}"/>` : "",
    opcoes.tamanho ? `<w:sz w:val="${opcoes.tamanho}"/>` : "",
    opcoes.destaque ? '<w:highlight w:val="yellow"/>' : "",
  ].join("");
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(texto)}</w:t></w:r>`;
}

function runs(ts: Trecho[], tamanho?: number) {
  return ts.flatMap((t) => marcarPendencias(t.texto).map((p) => run(p.texto, { negrito: t.negrito, destaque: p.pendencia, tamanho }))).join("");
}

function linhas(ls: Trecho[][]) {
  return ls.map((l) => runs(l)).join("<w:r><w:br/></w:r>");
}

function paragrafo(props: string, corpo: string) {
  return `<w:p><w:pPr>${props}</w:pPr>${corpo}</w:p>`;
}

export function corpoDocx(conteudo: string): string {
  return lerDocumento(conteudo)
    .map((b) => {
      switch (b.tipo) {
        case "titulo":
          return paragrafo('<w:jc w:val="center"/><w:spacing w:before="200" w:after="240"/>', runs(b.trechos.map((t) => ({ ...t, negrito: true })), 26));
        case "subtitulo":
          return paragrafo('<w:keepNext/><w:spacing w:before="200" w:after="120"/>', runs(b.trechos.map((t) => ({ ...t, negrito: true }))));
        case "centro":
          return paragrafo('<w:jc w:val="center"/><w:spacing w:after="160" w:line="300" w:lineRule="auto"/>', linhas(b.linhas));
        case "item":
          return paragrafo('<w:jc w:val="both"/><w:ind w:left="709" w:hanging="283"/><w:spacing w:after="120" w:line="360" w:lineRule="auto"/>', run("• ") + runs(b.trechos));
        case "quebra":
          return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
        default:
          return paragrafo('<w:jc w:val="both"/><w:ind w:firstLine="709"/><w:spacing w:after="160" w:line="360" w:lineRule="auto"/>', linhas(b.linhas));
      }
    })
    .join("");
}

// ------------------------------------------------------------------ logo no cabeçalho

interface Imagem {
  bytes: Uint8Array;
  extensao: "png" | "jpeg";
  largura: number;
  altura: number;
}

/** Lê a logo (data URL PNG ou JPEG) e o tamanho em pixels. */
function lerImagem(dataUrl: string | undefined): Imagem | null {
  const m = dataUrl ? /^data:image\/(png|jpe?g);base64,(.+)$/.exec(dataUrl) : null;
  if (!m) return null;
  const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
  if (m[1] === "png") {
    if (bytes.length < 24) return null;
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { bytes, extensao: "png", largura: v.getUint32(16), altura: v.getUint32(20) };
  }
  // JPEG: procura o marcador SOF com a altura e a largura
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marcador = bytes[i + 1];
    const tamanho = (bytes[i + 2] << 8) + bytes[i + 3];
    if ((marcador >= 0xc0 && marcador <= 0xc3) || (marcador >= 0xc5 && marcador <= 0xcb) || (marcador >= 0xcd && marcador <= 0xcf)) {
      return { bytes, extensao: "jpeg", altura: (bytes[i + 5] << 8) + bytes[i + 6], largura: (bytes[i + 7] << 8) + bytes[i + 8] };
    }
    i += 2 + tamanho;
  }
  return null;
}

/** Logo em linha, até 5 cm × 1,4 cm, mantendo a proporção. */
function desenhoLogo(img: Imagem): string {
  const EMU_CM = 360000;
  const escala = Math.min((5 * EMU_CM) / img.largura, (1.4 * EMU_CM) / img.altura);
  const cx = Math.max(1, Math.round(img.largura * escala));
  const cy = Math.max(1, Math.round(img.altura * escala));
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Logo"/>
<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="logo.${img.extensao}"/><pic:cNvPicPr/></pic:nvPicPr>
<pic:blipFill><a:blip r:embed="rLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>
</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';

export function docxDocumento(d: DocumentoArquivo): { arquivo: Buffer; nome: string } {
  const e = d.escritorio;
  const logo = lerImagem(e.logo?.dados);
  const subtitulo = [e.documento ? `${e.documento.length === 11 ? "CPF" : "CNPJ"} ${formatarDocumento(e.documento)}` : null, e.registro_oab ? `Registro OAB ${e.registro_oab}` : null]
    .filter(Boolean)
    .join(" · ");
  const rodape = [e.endereco, e.telefone ? `Tel. ${e.telefone}` : null, e.email].filter(Boolean).join(" · ");
  const borda = '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="4" w:color="C9C9C9"/></w:pBdr>';

  const cabecalho = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr ${NS}>${
    d.rascunho ? paragrafo('<w:jc w:val="right"/>', run("RASCUNHO — não protocolar", { negrito: true, cor: "B91C1C", tamanho: 16 })) : ""
  }${logo ? paragrafo("", desenhoLogo(logo)) : ""}${paragrafo(subtitulo ? "" : borda, run(e.nome, { negrito: true, tamanho: logo ? 18 : 24 }))}${
    subtitulo ? paragrafo(borda, run(subtitulo, { tamanho: 16, cor: "5F5F5F" })) : ""
  }</w:hdr>`;
  const rodapeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr ${NS}>${paragrafo('<w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="C9C9C9"/></w:pBdr><w:jc w:val="center"/>', run(rodape, { tamanho: 14, cor: "5F5F5F" }))}</w:ftr>`;

  const documento = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${NS}><w:body>${corpoDocx(d.conteudo)}<w:sectPr><w:headerReference w:type="default" r:id="rCabecalho"/><w:footerReference w:type="default" r:id="rRodape"/>
<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1701" w:right="1134" w:bottom="1134" w:left="1701" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>
<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;

  const tipos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rDoc" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rCore" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;

  const relsDocumento = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rEstilos" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rCabecalho" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
<Relationship Id="rRodape" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`;

  const relsCabecalho = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${
    logo ? `<Relationship Id="rLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.${logo.extensao}"/>` : ""
  }</Relationships>`;

  const agora = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${xml(d.titulo)}</dc:title><dc:creator>${xml(e.nome)}</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${agora}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${agora}</dcterms:modified></cp:coreProperties>`;

  const arquivos: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(tipos),
    "_rels/.rels": strToU8(rels),
    "docProps/core.xml": strToU8(core),
    "word/document.xml": strToU8(documento),
    "word/styles.xml": strToU8(estilos),
    "word/header1.xml": strToU8(cabecalho),
    "word/footer1.xml": strToU8(rodapeXml),
    "word/_rels/document.xml.rels": strToU8(relsDocumento),
    "word/_rels/header1.xml.rels": strToU8(relsCabecalho),
  };
  if (logo) arquivos[`word/media/logo.${logo.extensao}`] = logo.bytes;
  return { arquivo: Buffer.from(zipSync(arquivos, { level: 6 })), nome: nomeArquivo([d.titulo], "docx") };
}
