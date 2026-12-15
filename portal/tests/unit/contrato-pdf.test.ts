import { describe, expect, it } from "vitest";
import { gerarPdfContrato, type ContratoPdf } from "@/lib/honorarios/contrato-pdf";

/** Contrato fictício; o número de parágrafos da última cláusula muda onde o fecho cai na página. */
function contrato(extras: number, registro = false): ContratoPdf {
  return {
    numero: "0009/2026",
    titulo: "Contrato de prestação de serviços contábeis",
    escritorio: { nome: "Escritório Exemplo", razao_social: "ESCRITORIO EXEMPLO LTDA", cnpj: "11222333000181", endereco: "Rua Fictícia, 100, Centro, Porto Nacional/TO", contato: null },
    preambulo: ["CONTRATADA: ESCRITORIO EXEMPLO LTDA (dados fictícios).", "CONTRATANTE: EMPRESA EXEMPLO LTDA (dados fictícios)."],
    clausulas: [
      { titulo: "Objeto", paragrafos: ["O presente contrato tem por objeto a prestação de serviços contábeis.", ...Array.from({ length: 6 }, (_, i) => `${String.fromCharCode(97 + i)}) Serviço de exemplo número ${i + 1}, descrito de forma resumida para o teste.`)] },
      { titulo: "Honorários", paragrafos: ["Os honorários mensais são de R$ 1.000,00 (mil reais).", "O pagamento vence no dia 10 de cada mês."] },
      { titulo: "Vigência", paragrafos: ["O contrato vigora por prazo indeterminado.", ...Array.from({ length: extras }, (_, i) => `Parágrafo adicional ${i + 1} para deslocar o fecho do contrato ao longo da página e conferir a quebra.`)] },
      { titulo: "Foro", paragrafos: ["Fica eleito o foro da comarca de Porto Nacional/TO."] },
    ],
    localData: "Porto Nacional/TO, 15 de dezembro de 2026.",
    assinaturas: { contratada: "ESCRITORIO EXEMPLO LTDA — CNPJ 11.222.333/0001-81", contratante: "EMPRESA EXEMPLO LTDA — CNPJ 11.444.777/0001-61" },
    registro: registro
      ? {
          hashEnvio: "a".repeat(64),
          escritorio: null,
          cliente: { nome: "Pessoa Exemplo", cpf: "52998224725", email: null, data: "15/12/2026 10:00", ip: null, navegador: null, metodo: "sessao" },
        }
      : undefined,
  };
}

async function paginas(pdf: Buffer): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const { text } = await extractText(doc, { mergePages: false });
  return text.map((t) => t.replace(/\s+/g, " "));
}

describe("contrato em PDF: quebra de página", () => {
  it("o fecho, a data, as linhas e os nomes das partes ficam sempre na mesma página", async () => {
    for (let extras = 0; extras <= 40; extras += 2) {
      const p = await paginas(await gerarPdfContrato(contrato(extras)));
      const fecho = p.findIndex((t) => t.includes("E, por estarem de acordo"));
      expect(fecho, `extras=${extras}`).toBeGreaterThanOrEqual(0);
      const pagina = p[fecho];
      expect(pagina, `extras=${extras}`).toContain("15 de dezembro de 2026");
      expect(pagina, `extras=${extras}`).toContain("CONTRATANTE");
      expect(pagina, `extras=${extras}`).toContain("EMPRESA EXEMPLO LTDA — CNPJ");
      expect(pagina, `extras=${extras}`).toContain("Assinado eletronicamente pelo portal");
    }
  }, 120_000);

  it("título de cláusula não fica sozinho no pé da página", async () => {
    for (let extras = 0; extras <= 40; extras += 1) {
      const p = await paginas(await gerarPdfContrato(contrato(extras)));
      for (const t of p) {
        // Tira o rodapé da página e vê o que sobra no fim do texto
        const corpo = t.replace(/Contrato de prestação de serviços contábeis nº 0009\/2026 Página \d+ de \d+\s*$/, "").trim();
        expect(corpo, `extras=${extras}`).not.toMatch(/CLÁUSULA [A-ZÁÉÍÓÚÊÂÔÇ]+ — [A-ZÁÉÍÓÚÊÂÔÇ ]+$/);
      }
    }
  }, 120_000);

  it("a via final continua com o registro das assinaturas em página própria", async () => {
    const p = await paginas(await gerarPdfContrato(contrato(10, true)));
    expect(p.at(-1)).toContain("REGISTRO DAS ASSINATURAS");
    expect(p.at(-1)).not.toContain("E, por estarem de acordo");
  });
});
