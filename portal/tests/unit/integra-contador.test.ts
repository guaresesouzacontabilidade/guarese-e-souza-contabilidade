import { describe, expect, it } from "vitest";
import { cabecalhosAutenticacao, lerDasGerado, lerTokens, pedidoGerarDas } from "@/lib/integra-contador/servicos";

const PDF = Buffer.from("%PDF-1.4 teste").toString("base64");

describe("Integra Contador (montagem e leitura, sem chamar o Serpro)", () => {
  it("autenticação: Basic com as chaves e Role-Type TERCEIROS", () => {
    const c = cabecalhosAutenticacao("chave", "segredo");
    expect(c.Authorization).toBe(`Basic ${Buffer.from("chave:segredo").toString("base64")}`);
    expect(c["Role-Type"]).toBe("TERCEIROS");
  });

  it("lê os tokens e recusa resposta sem eles", () => {
    const t = lerTokens(JSON.stringify({ access_token: "a", jwt_token: "j", expires_in: 2008 }), 0);
    expect(t).toEqual({ accessToken: "a", jwtToken: "j", expiraEm: 1948000 });
    expect(() => lerTokens("{}")).toThrow(/chaves de acesso/);
  });

  it("pedido do Gerar DAS (PGDASD / GERARDAS12) com a data de pagamento", () => {
    const p = pedidoGerarDas({ escritorioCnpj: "62.935.399/0001-50", contribuinte: "11.222.333/0001-81", competencia: "2026-10-01", dataConsolidacao: "2026-12-22" });
    expect(p.contratante).toEqual({ numero: "62935399000150", tipo: 2 });
    expect(p.contribuinte).toEqual({ numero: "11222333000181", tipo: 2 });
    expect(p.pedidoDados.idSistema).toBe("PGDASD");
    expect(p.pedidoDados.idServico).toBe("GERARDAS12");
    expect(JSON.parse(p.pedidoDados.dados)).toEqual({ periodoApuracao: "202610", dataConsolidacao: "20261222" });
  });

  it("lê o DAS gerado (dados como texto JSON)", () => {
    const corpo = JSON.stringify({
      status: 200,
      mensagens: [],
      dados: JSON.stringify([
        { pdf: PDF, cnpjCompleto: "11222333000181", detalhamento: [{ numeroDocumento: "07202612345678901", dataVencimento: "20261222", valores: { principal: 1842.37, multa: 107.42, juros: 18.42, total: 1968.21 } }] },
      ]),
    });
    const d = lerDasGerado(corpo);
    expect(d.vencimento).toBe("2026-12-22");
    expect(d.total).toBe(1968.21);
    expect(d.multa).toBe(107.42);
    expect(d.pdf.subarray(0, 4).toString()).toBe("%PDF");
  });

  it("sem PDF, mostra a mensagem do Serpro", () => {
    const corpo = JSON.stringify({ status: 400, mensagens: [{ codigo: "Erro-PGDASD-001", texto: "Procuração não encontrada" }], dados: "" });
    expect(() => lerDasGerado(corpo)).toThrow(/Procuração não encontrada/);
  });
});
