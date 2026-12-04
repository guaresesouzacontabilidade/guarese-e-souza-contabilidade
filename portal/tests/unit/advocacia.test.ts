import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { cnjValido, formatarCnj, formatarOab, segmentoCnj } from "@/lib/advocacia/rotulos";
import { lerDocumento, pendencias, trechos } from "@/lib/advocacia/formato";
import { CAMPOS, preencher, qualificacao, temCampos, type DadosPreenchimento, type PessoaDoc } from "@/lib/advocacia/preencher";
import { MODELOS_PRONTOS, modeloPronto } from "@/lib/advocacia/modelos";
import { docxDocumento } from "@/lib/advocacia/docx";
import { pdfDocumento } from "@/lib/advocacia/pdf";

const MARIA: PessoaDoc = {
  tipo_pessoa: "PF",
  nome: "Maria da Silva",
  documento: "52998224725",
  genero: "F",
  nacionalidade: "Brasileira",
  estado_civil: "casado",
  profissao: "Professora",
  rg: "123456",
  rg_orgao: "SSP/TO",
  email: "maria@exemplo.test",
  cep: "77001002",
  logradouro: "Rua das Flores",
  numero: "10",
  complemento: null,
  bairro: "Centro",
  cidade: "Palmas",
  uf: "TO",
};

const DADOS: DadosPreenchimento = {
  cliente: MARIA,
  parte: {
    tipo_pessoa: "PJ",
    nome: "Loja Exemplo Ltda",
    documento: "11444777000161",
    genero: null,
    nacionalidade: null,
    estado_civil: null,
    profissao: null,
    cep: null,
    logradouro: "Avenida JK",
    numero: "500",
    complemento: "Sala 2",
    bairro: null,
    cidade: "Palmas",
    uf: "TO",
  },
  processo: {
    numero: "00008323520184013202",
    titulo: "Ação de cobrança",
    area: "civel",
    classe: "Procedimento comum",
    assunto: null,
    orgao: "2ª Vara Cível",
    comarca: "Palmas",
    uf: "TO",
    tribunal: "TJTO",
    valor_causa: "15000.50",
  },
  advogado: { nome: "Ana Souza", genero: "F", categoria: "advogado", oab_numero: "12345", oab_uf: "TO", email: null, telefone: null },
  equipe: [
    { nome: "Ana Souza", genero: "F", categoria: "advogado", oab_numero: "12345", oab_uf: "TO", email: null, telefone: null },
    { nome: "Bruno Lima", genero: "M", categoria: "advogado", oab_numero: "678", oab_uf: "TO", email: null, telefone: null },
  ],
  escritorio: { nome: "Souza Advogados", documento: null, registro_oab: null, endereco: "Quadra 104 Sul, Rua SE 5, Palmas/TO", cidade: "Palmas/TO", telefone: null, email: "contato@souza.test" },
  hoje: "2026-12-04",
};

describe("número do processo (CNJ)", () => {
  it("confere o dígito verificador pelo módulo 97", () => {
    expect(cnjValido("0000832-35.2018.4.01.3202")).toBe(true);
    expect(cnjValido("00008323520184013202")).toBe(true);
    expect(cnjValido("0000832-35.2018.4.01.3203")).toBe(false);
    expect(cnjValido("123")).toBe(false);
  });
  it("formata e diz o segmento da Justiça", () => {
    expect(formatarCnj("00008323520184013202")).toBe("0000832-35.2018.4.01.3202");
    expect(segmentoCnj("00008323520184013202")).toBe("Justiça Federal");
  });
  it("formata a OAB como nas peças", () => {
    expect(formatarOab("12345", "TO")).toBe("OAB/TO nº 12.345");
    expect(formatarOab("1234A", "GO")).toBe("OAB/GO nº 1.234-A");
  });
});

describe("formato do texto", () => {
  it("lê título, subtítulo, parágrafo, itens, linhas centralizadas e quebra de página", () => {
    const b = lerDocumento("# PROCURAÇÃO\n\n## I — DOS FATOS\nLinha um\nlinha dois\n\n- item\n>> Palmas\n>> assinatura\n[quebra de página]\nFim");
    expect(b.map((x) => x.tipo)).toEqual(["titulo", "subtitulo", "paragrafo", "item", "centro", "quebra", "paragrafo"]);
    expect(b[2].tipo === "paragrafo" && b[2].linhas.length).toBe(2);
    expect(b[4].tipo === "centro" && b[4].linhas.length).toBe(2);
  });
  it("marca negrito e acha as pendências em maiúsculas", () => {
    expect(trechos("um **dois** três")).toEqual([
      { texto: "um ", negrito: false },
      { texto: "dois", negrito: true },
      { texto: " três", negrito: false },
    ]);
    expect(pendencias("Fatos: [DESCREVER OS FATOS]. Valor [sic]. [PREENCHER: CPF do cliente]")).toEqual(["[DESCREVER OS FATOS]", "[PREENCHER: CPF do cliente]"]);
  });
});

describe("preenchimento dos modelos", () => {
  it("monta a qualificação completa com a concordância de gênero", () => {
    expect(qualificacao(MARIA, "do cliente")).toBe(
      "MARIA DA SILVA, brasileira, casada, professora, portadora da cédula de identidade RG nº 123456 SSP/TO, inscrita no CPF sob o nº 529.982.247-25, endereço eletrônico maria@exemplo.test, residente e domiciliada na Rua das Flores, nº 10, Centro, Palmas/TO, CEP 77001-002",
    );
  });
  it("não inventa o que falta: vira pendência", () => {
    const q = qualificacao({ ...MARIA, documento: null, estado_civil: null, genero: null, logradouro: null }, "do cliente");
    expect(q).toContain("[PREENCHER: estado civil do cliente]");
    expect(q).toContain("inscrito(a) no CPF sob o nº [PREENCHER: CPF do cliente]");
    expect(q).toContain("residente e domiciliado(a) na [PREENCHER: endereço do cliente]");
  });
  it("preenche processo, valor por extenso, advogados, endereçamento e assinatura", () => {
    const t = preencher("{{processo.enderecamento}}\n{{processo.numero}} — {{processo.valor_causa}}\n{{advogados.qualificacao}}\n{{assinatura}}\n{{campo.inexistente}}", DADOS);
    expect(t).toContain("EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) FEDERAL DA 2ª VARA CÍVEL DA SEÇÃO JUDICIÁRIA DE PALMAS/TO");
    expect(t).toContain("0000832-35.2018.4.01.3202 — R$ 15.000,50 (quinze mil reais e cinquenta centavos)");
    expect(t).toContain("ANA SOUZA, advogada inscrita na OAB/TO nº 12.345 e BRUNO LIMA, advogado inscrito na OAB/TO nº 678, com escritório profissional na Quadra 104 Sul");
    expect(t).toContain("onde recebem as intimações");
    expect(t).toContain(">> Palmas/TO, 4 de dezembro de 2026");
    expect(t).toContain(">> **ANA SOUZA**");
    expect(t).toContain("[PREENCHER: campo.inexistente]");
    expect(temCampos(t)).toBe(false);
  });
  it("não repete o lugar quando a vara já diz a comarca", () => {
    const comarca = (orgao: string, area = "civel", numero: string | null = null) =>
      preencher("{{processo.enderecamento}}", { ...DADOS, processo: { ...DADOS.processo!, numero, tribunal: null, area, orgao, comarca: "Palmas", uf: "TO" } });
    expect(comarca("2ª Vara Cível da Comarca de Palmas")).toBe("EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA 2ª VARA CÍVEL DA COMARCA DE PALMAS/TO");
    expect(comarca("1ª Vara do Trabalho de Palmas", "trabalhista")).toBe("EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) DA 1ª VARA DO TRABALHO DE PALMAS/TO");
    expect(comarca("2ª Vara Cível")).toBe("EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA 2ª VARA CÍVEL DA COMARCA DE PALMAS/TO");
  });
  it("qualifica a pessoa jurídica", () => {
    expect(qualificacao(DADOS.parte, "da parte contrária")).toBe(
      "LOJA EXEMPLO LTDA, pessoa jurídica de direito privado, inscrita no CNPJ sob o nº 11.444.777/0001-61, com sede na Avenida JK, nº 500, Sala 2, Palmas/TO",
    );
  });
});

describe("modelos prontos", () => {
  it("têm código único e só usam campos conhecidos", () => {
    const codigos = MODELOS_PRONTOS.map((m) => m.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
    const conhecidos = new Set(CAMPOS.map((c) => c.chave));
    for (const m of MODELOS_PRONTOS) {
      for (const [, chave] of m.conteudo.matchAll(/\{\{\s*([a-z_.]+)\s*\}\}/g)) expect(conhecidos.has(chave), `${m.codigo}: {{${chave}}}`).toBe(true);
    }
    expect(MODELOS_PRONTOS.length).toBeGreaterThanOrEqual(25);
    expect(modeloPronto("procuracao")?.categoria).toBe("contratacao");
  });
  it("a procuração sai preenchida, com os poderes do art. 105 do CPC", () => {
    const t = preencher(modeloPronto("procuracao")!.conteudo, DADOS);
    expect(t).toContain("**OUTORGANTE:** MARIA DA SILVA, brasileira");
    expect(t).toContain("art. 105 do Código de Processo Civil");
    expect(pendencias(t)).toEqual(["[DESCREVER A FINALIDADE, SE HOUVER]"]);
  });
});

describe("arquivos", () => {
  const documento = {
    titulo: "Procuração",
    conteudo: preencher(modeloPronto("procuracao")!.conteudo, DADOS),
    rascunho: true,
    escritorio: { nome: "Souza Advogados", documento: "11444777000161", registro_oab: "123/TO", endereco: "Quadra 104 Sul", telefone: null, email: null, logo: null },
  };
  it("Word: pacote com o documento, o timbre e o texto", () => {
    const { arquivo, nome } = docxDocumento(documento);
    expect(nome).toMatch(/\.docx$/);
    const partes = unzipSync(new Uint8Array(arquivo));
    expect(Object.keys(partes)).toEqual(expect.arrayContaining(["[Content_Types].xml", "word/document.xml", "word/header1.xml", "word/footer1.xml"]));
    const corpo = strFromU8(partes["word/document.xml"]);
    expect(corpo).toContain("PROCURAÇÃO");
    expect(corpo).toContain("MARIA DA SILVA");
    expect(corpo).toContain('<w:highlight w:val="yellow"/>');
    expect(strFromU8(partes["word/header1.xml"])).toContain("RASCUNHO");
    expect(corpo).not.toMatch(/&(?!amp;|lt;|gt;|quot;)/);
  });
  it("PDF timbrado", async () => {
    const { arquivo, nome } = await pdfDocumento(documento);
    expect(nome).toMatch(/\.pdf$/);
    expect(arquivo.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
