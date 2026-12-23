import { describe, expect, it, vi } from "vitest";
import { ciotDoMdfe, dataHoraBrasilia, lerRetornoAntt, montarDeclaracaoCiot, rntrc9, type EntradaCiot } from "@/lib/ciot/declaracao";

vi.mock("server-only", () => ({}));

const agora = new Date("2026-12-23T15:00:00Z"); // 12:00 em Brasília
const base: EntradaCiot = {
  idOperacao: "123456789012",
  contratado: { documento: "11.444.777/0001-61", rntrc: "55165255" },
  contratante: { documento: "11.222.333/0001-81" },
  destinatario: { documento: "529.982.247-25" },
  valorFrete: 9500,
  declaradoEm: agora,
  inicioViagem: "2026-12-23",
  fimViagem: "2026-12-26",
  veiculos: [
    { placa: "qba-1c23", automotor: true, cavalo: true, eixos: 3 },
    { placa: "QBB2D34", automotor: false, eixos: 3 },
  ],
  origem: { codigoMunicipio: "5203401", cep: "76245-000" },
  destino: { codigoMunicipio: "3170206", cep: "38400-000" },
  distanciaKm: 820,
  carga: { natureza: "1201", pesoKg: 37000, tipo: "1" },
  pagamento: { tipo: "6", chavePix: "11444777000161", creditado: "11444777000161" },
  altoDesempenho: false,
  retornoVazio: true,
};

describe("CIOT direto na ANTT: mensagem de declaração", () => {
  it("carga lotação da frota própria, no leiaute do manual da ANTT", () => {
    expect(montarDeclaracaoCiot(base)).toEqual({
      IdOperacaoTransporte: "123456789012",
      TipoOperacao: 1,
      CpfCnpjContratado: "11444777000161",
      RNTRCContratado: "055165255",
      CpfCnpjContratante: "11222333000181",
      CpfCnpjDestinatario: "52998224725",
      ValorFrete: 9500,
      DataDeclaracao: "2026-12-23T12:00:00",
      IndContingencia: false,
      DataInicioViagem: "2026-12-23",
      DataFimViagem: "2026-12-26",
      Veiculos: [
        { Placa: "QBA1C23", NumeroEixos: "3" },
        { Placa: "QBB2D34", NumeroEixos: "3" },
      ],
      OrigemDestino: [{ Origem: { CepOrigem: "76245000" }, Destino: { CepDestino: "38400000" }, DistanciaPercorrida: 820 }],
      DadosCarga: { CodigoNaturezaCarga: 1201, PesoCarga: 37000, CodigoTipoCarga: 1 },
      InfPagamento: [{ TipoPagamento: 6, ChavePix: "11444777000161", CpfCnpjCreditado: "11444777000161", IndPagamento: 0 }],
      InfIndicadoresOperacionais: { IndAltoDesempenho: false, IndRetornoVazio: true, ComposicaoVeicular: true },
    });
  });

  it("origem e destino usam a mesma forma de localização; conta bancária e parcelas", () => {
    const m = montarDeclaracaoCiot({
      ...base,
      destino: { codigoMunicipio: "3170206" },
      pagamento: { tipo: "2", banco: "748", agencia: "0911", conta: "12345-6", creditado: "11444777000161", parcelas: [{ numero: 1, vencimento: "2027-01-10", valor: 4750 }, { numero: 2, vencimento: "2027-02-10", valor: 4750 }] },
    });
    expect(m.OrigemDestino).toEqual([{ Origem: { CodigoMunicipioOrigem: 5203401 }, Destino: { CodigoMunicipioDestino: 3170206 }, DistanciaPercorrida: 820 }]);
    expect(m.InfPagamento).toEqual([
      { TipoPagamento: 2, CodigoInstituicaoFinanceira: 748, NumeroAgencia: "0911", NumeroConta: "12345-6", CpfCnpjCreditado: "11444777000161", IndPagamento: 1, NumeroParcela: 1, DataVencimento: "2027-01-10", ValorParcela: 4750 },
      { TipoPagamento: 2, CodigoInstituicaoFinanceira: 748, NumeroAgencia: "0911", NumeroConta: "12345-6", CpfCnpjCreditado: "11444777000161", IndPagamento: 1, NumeroParcela: 2, DataVencimento: "2027-02-10", ValorParcela: 4750 },
    ]);
  });

  it("recusa antes o que a ANTT recusaria", () => {
    const t = (m: Partial<EntradaCiot>) => () => montarDeclaracaoCiot({ ...base, ...m });
    expect(t({ inicioViagem: "2026-12-22" })).toThrow(/antes de hoje/);
    expect(t({ fimViagem: "2026-12-20" })).toThrow(/antes do início/);
    expect(t({ inicioViagem: "2027-02-01", fimViagem: "2027-02-02" })).toThrow(/30 dias/);
    expect(t({ veiculos: [base.veiculos[0]] })).toThrow(/carreta/);
    expect(t({ veiculos: [{ ...base.veiculos[0], eixos: 5 }, base.veiculos[1]] })).toThrow(/eixos/);
    expect(t({ veiculos: [base.veiculos[1]] })).toThrow(/um caminhão/);
    expect(t({ origem: { codigoMunicipio: "5203401" }, destino: { codigoMunicipio: "5203401" } })).toThrow(/mesmo município/);
    expect(t({ distanciaKm: 0 })).toThrow(/distância/);
    expect(t({ carga: { ...base.carga, natureza: "12" } })).toThrow(/natureza/);
    expect(t({ valorFrete: 0 })).toThrow(/valor do frete/);
    expect(t({ pagamento: { tipo: "1", creditado: "11444777000161" } })).toThrow(/como o frete é pago/);
    expect(t({ pagamento: { tipo: "6", creditado: "11444777000161" } })).toThrow(/Pix/);
    expect(t({ idOperacao: "12" })).toThrow(/Identificador/);
  });

  it("RNTRC de 8 números ganha o zero; data no horário de Brasília; CIOT do MDF-e sem o verificador", () => {
    expect(rntrc9("55165255")).toBe("055165255");
    expect(rntrc9("055165255")).toBe("055165255");
    expect(() => rntrc9("1234567")).toThrow();
    expect(dataHoraBrasilia(new Date("2026-12-24T01:30:05Z"))).toBe("2026-12-23T22:30:05");
    expect(ciotDoMdfe("1234567890121234")).toBe("123456789012");
    expect(ciotDoMdfe("123456789012")).toBe("123456789012");
    expect(() => ciotDoMdfe("123")).toThrow();
  });

  it("lê sucesso e rejeição da ANTT (código simples ou lista)", () => {
    const ok = lerRetornoAntt('{"CodigoIdentificacaoOperacao":"123456789012","CodigoVerificador":"4321","Protocolo":"P1","Codigo":"110","Mensagem":"Dados inseridos com sucesso!"}');
    expect(ok.ok).toBe(true);
    expect(ok.protocolo).toBe("P1");
    const rej = lerRetornoAntt('{"codigo":["291"],"mensagem":["Rejeição: O valor do frete informado é menor do que o valor mínimo de frete estabelecido."]}');
    expect(rej.ok).toBe(false);
    expect(rej.mensagens[0]).toMatch(/valor mínimo/);
    expect(lerRetornoAntt("<html>").ok).toBe(false);
  });
});

describe("gerador de identificador da ANTT", () => {
  it("pede o token com a chave e depois o identificador com o documento", async () => {
    const { obterIdentificadorCiot } = await import("@/lib/ciot/antt");
    const chamadas: { url: string; init: RequestInit }[] = [];
    const buscar = (async (url: string, init: RequestInit) => {
      chamadas.push({ url, init });
      return new Response(url.endsWith("/token") ? '{"token":"abc"}' : '{"dados":{"ciot":"123456789012"}}', { status: 200 });
    }) as unknown as typeof fetch;
    expect(await obterIdentificadorCiot("11444777000161", { chave: "k", base: "https://gerador.teste", buscar })).toBe("123456789012");
    expect(chamadas[0].url).toBe("https://gerador.teste/token");
    expect((chamadas[0].init.headers as Record<string, string>).chave).toBe("k");
    expect((chamadas[1].init.headers as Record<string, string>).Authorization).toBe("Bearer abc");
    expect(chamadas[1].init.body).toBe('{"cpfCnpj":"11444777000161"}');
    const falha = (async () => new Response("nao", { status: 403 })) as unknown as typeof fetch;
    await expect(obterIdentificadorCiot("11444777000161", { chave: "k", base: "https://gerador.teste", buscar: falha })).rejects.toThrow(/HTTP 403/);
  });
});
