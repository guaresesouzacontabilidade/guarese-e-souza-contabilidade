import { describe, expect, it } from "vitest";
import { lerGuiaDoTexto, pareceDasPeloNome } from "@/lib/guias/leitura-pdf";

// Textos no formato que o PDF traz (dados fictícios)
const DAS = `Documento de Arrecadação
do Simples Nacional
11.222.333/0001-81 EMPRESA FICTÍCIA LTDA
Período de Apuração Data de Vencimento Número do Documento
07.20.26355.0000000-0 Pagar este documento até
21/12/2026Observações
Valor Total do Documento
1.175,21
CNPJ Razão Social
novembro/2026 21/12/2026
Código PrincipalDenominação TotalMulta Juros
1001 IRPJ - SIMPLES NACIONAL 9,64 9,64
Totais 1.175,21 1.175,21
Documento de Arrecadação do Simples Nacional
Número: 07.20.26355.0000000-0
Pagar até: 21/12/2026
Valor: 1.175,21
Pague com o PIX`;

const DARF = `MINISTÉRIO DA FAZENDA
Documento de Arrecadação de Receitas Federais
DARF
Período de Apuração 30/11/2026
Data de Vencimento 20/12/2026
Pagar este documento até 20/12/2026
Valor Total do Documento 2.345,67`;

const RECIBO = `Recibo de Entrega da Apuração do Simples Nacional
PGDAS-D
Período de Apuração: 11/2026
Valor total do débito declarado: 175,21
Data da transmissão: 21/12/2026`;

describe("guias: leitura do PDF", () => {
  it("reconhece o DAS do Simples com vencimento, valor e mês", () => {
    expect(lerGuiaDoTexto(DAS)).toEqual({ tipo: "das", vencimento: "2026-12-21", valor: 1175.21, competencia: "2026-11-01" });
  });

  it("reconhece o DARF pelo período de apuração e vencimento", () => {
    expect(lerGuiaDoTexto(DARF)).toEqual({ tipo: "darf", vencimento: "2026-12-20", valor: 2345.67, competencia: "2026-11-01" });
  });

  it("não confunde o recibo do PGDAS-D nem outros textos com guia", () => {
    expect(lerGuiaDoTexto(RECIBO)).toBeNull();
    expect(lerGuiaDoTexto("Contrato social da empresa. Valor: 10,00")).toBeNull();
    expect(lerGuiaDoTexto("")).toBeNull();
    expect(lerGuiaDoTexto(null)).toBeNull();
    // Título de guia sem o "Pagar até" (ex.: extrato que cita o DAS)
    expect(lerGuiaDoTexto("Extrato do Simples. Documento de Arrecadação do Simples Nacional nº 1. Valor: 10,00")).toBeNull();
  });

  it("ignora data impossível e valor zerado", () => {
    const g = lerGuiaDoTexto("Documento de Arrecadação do Simples Nacional\nPagar até: 31/02/2026\nValor: 0,00");
    expect(g).toBeNull();
  });

  it("reconhece o nome que o PGDAS-D dá ao DAS", () => {
    expect(pareceDasPeloNome("PGDASD-DAS-36490090202611001.pdf")).toBe(true);
    expect(pareceDasPeloNome("pgdasd-das-1.pdf")).toBe(true);
    expect(pareceDasPeloNome("PGDASD-RECIBO-36490090202611001.pdf")).toBe(false);
    expect(pareceDasPeloNome("extrato.pdf")).toBe(false);
  });
});
