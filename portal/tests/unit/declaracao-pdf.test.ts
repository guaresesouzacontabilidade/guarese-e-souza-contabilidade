import { describe, expect, it } from "vitest";
import { crc32, deflateSync } from "node:zlib";
import { gerarPdfDeclaracao, type DeclaracaoPdf } from "@/lib/declaracoes/pdf";

/** PNG de uma cor só, para simular o logotipo largo do cliente. */
function pngLiso(largura: number, altura: number) {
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
  const linha = Buffer.concat([Buffer.from([0]), Buffer.alloc(largura * 3, 0x33)]);
  const img = deflateSync(Buffer.concat(Array.from({ length: altura }, () => linha)));
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloco("IHDR", ihdr), bloco("IDAT", img), bloco("IEND", Buffer.alloc(0))]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

/** Declaração de exemplo (dados fictícios), com endereço longo e logotipo largo do cliente. */
function declaracao(meses: number, observacao: string | null = null): DeclaracaoPdf {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    empresa: {
      razao: "EMPRESA EXEMPLO PROJETOS E SOLUCOES LTDA",
      documento: "11444777000161",
      endereco: "RUA DOUTOR EXEMPLO DA SILVA, nº 527, QUADRA 1 LOTE 05 PAVIMENTO SUPERIOR SALA 05, CENTRO, Porto Nacional – TO, CEP 77.500-000",
    },
    escritorio: {
      nome: "Escritório Exemplo",
      razao: "ESCRITORIO EXEMPLO CONTABILIDADE E GESTAO LTDA",
      cnpj: "11444777000161",
      endereco: "Praça Exemplo, nº 1, Centro, Porto Nacional – TO",
      email: "contato@exemplo.com.br",
      telefone: "(63) 99999-0000",
    },
    logoEscritorio: null,
    logoCliente: { dados: pngLiso(900, 220) },
    periodo: { inicio: "2023-01-01", fim: "2025-12-01" },
    meses: Array.from({ length: meses }, (_, i) => ({ competencia: `${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`, valor: 15000 + i * 700 })),
    finalidade: "CADASTRO",
    observacao,
    cidade: "Porto Nacional",
    uf: "TO",
    data: "2026-12-04",
    representante: { nome: "FULANO DE TAL", cpf: "52998224725", cargo: "Sócio administrador" },
    contador: { nome: "CICLANO DE TAL", crc: "TO-000000/O" },
    situacao: "emitida",
    emitidaEm: "2026-12-04T15:00:00Z",
  };
}

async function lerPdf(pdf: Buffer) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const { text, totalPages } = await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: true });
  return { texto: text.replace(/\s+/g, " "), paginas: totalPages };
}

const OBSERVACAO = "Valores conforme as notas fiscais emitidas e os extratos bancários do período, conferidos pelo escritório. Não inclui receitas financeiras nem a venda de bens do ativo imobilizado.";

describe("declaração de faturamento em PDF", () => {
  it.each([12, 24, 36])("cabe numa folha com as assinaturas, mesmo com endereço longo e logotipo largo (%i meses)", async (meses) => {
    const { texto, paginas } = await lerPdf(await gerarPdfDeclaracao(declaracao(meses, meses === 36 ? OBSERVACAO : null)));
    expect(paginas).toBe(1);
    expect(texto).toContain("Por ser expressão da verdade, firmamos a presente declaração.");
    expect(texto).toContain("FULANO DE TAL");
    expect(texto).toContain("CICLANO DE TAL");
  });
});
