import { afterEach, describe, expect, it, vi } from "vitest";
import { diaDoTribunal, enderecoDataJud, lerRespostaDataJud, tipoDoMovimento, tribunalDataJud } from "@/lib/advocacia/datajud-regras";
import { consultarDataJud, executarDataJud, sincronizarProcesso, testarChaveDataJud } from "@/lib/advocacia/datajud";
import { cifrar } from "@/lib/notas-automaticas/cripto";
import type { Job } from "@/lib/jobs/executor";
import type { ClienteAdmin } from "@/lib/supabase/admin";

// Número fictício (Justiça Federal, TRF da 1ª Região) usado só nestes testes
const NUMERO = "0000832-35.2018.4.01.3202";
const DIGITOS = "00008323520184013202";

/** Resposta no formato da API pública do DataJud, com dados inventados para o teste. */
function respostaFicticia() {
  return {
    hits: {
      hits: [
        {
          _source: {
            numeroProcesso: DIGITOS,
            tribunal: "TRF1",
            grau: "G1",
            dataAjuizamento: "20180301000000",
            dataHoraUltimaAtualizacao: "2024-01-10T12:00:00.000Z",
            classe: { codigo: 7, nome: "Procedimento Comum Cível" },
            orgaoJulgador: { codigo: 1, nome: "1ª Vara Federal de Exemplo" },
            sistema: { nome: "PJe" },
            assuntos: [{ nome: "Indenização por Dano Moral" }, [{ nome: "Responsabilidade Civil" }]],
            movimentos: [
              { codigo: 26, nome: "Distribuição", dataHora: "2018-03-01T13:00:00.000Z", complementosTabelados: [{ nome: "sorteio" }] },
              { codigo: 11010, nome: "Mero expediente", dataHora: "2018-03-05T13:00:00.000Z" },
              // A mesma movimentação repetida na resposta entra uma vez só
              { codigo: 11010, nome: "Mero expediente", dataHora: "2018-03-05T13:00:00.000Z" },
              { codigo: 219, nome: "Procedência", dataHora: "2019-06-10T02:30:00.000Z" },
              { nome: "Sem data" },
            ],
          },
        },
        {
          _source: {
            numeroProcesso: DIGITOS,
            tribunal: "TRF1",
            grau: "G2",
            dataAjuizamento: "20190801000000",
            dataHoraUltimaAtualizacao: "2024-05-20T12:00:00.000Z",
            classe: { nome: "Apelação Cível" },
            orgaoJulgador: { nome: "5ª Turma" },
            assuntos: [{ nome: "Indenização por Dano Moral" }],
            movimentos: [{ codigo: 22, nome: "Baixa Definitiva", dataHora: "2024-05-20T12:00:00.000Z" }],
          },
        },
        // Registro de outro processo (a busca por texto pode trazer parecidos): fica de fora
        { _source: { numeroProcesso: "99999999999999999999", grau: "G1", movimentos: [{ codigo: 1, nome: "Outro", dataHora: "2020-01-01T00:00:00Z" }] } },
      ],
    },
  };
}

describe("tribunal pelo número do processo", () => {
  it.each([
    ["5001234-56.2023.8.27.2729", "tjto"],
    ["0701234-56.2023.8.07.0001", "tjdft"],
    ["1001234-56.2023.8.26.0100", "tjsp"],
    ["0001234-56.2023.5.10.0001", "trt10"],
    ["0001234-56.2023.5.00.0000", "tst"],
    ["0600123-45.2024.6.27.0001", "tre-to"],
    ["0600123-45.2024.6.00.0000", "tse"],
    [NUMERO, "trf1"],
    ["1234567-89.2023.3.00.0000", "stj"],
    ["0001234-56.2023.7.00.0000", "stm"],
    ["0001234-56.2023.9.13.0001", "tjmmg"],
  ])("%s → %s", (numero, tribunal) => {
    expect(tribunalDataJud(numero)).toBe(tribunal);
  });

  it("fora da API pública (STF) ou número incompleto: nenhum tribunal", () => {
    expect(tribunalDataJud("0001234-56.2023.1.00.0000")).toBeNull();
    expect(tribunalDataJud("0001234-56.2023.4.09.0000")).toBeNull();
    expect(tribunalDataJud("12345")).toBeNull();
    expect(tribunalDataJud(null)).toBeNull();
  });

  it("endereço da API do tribunal", () => {
    expect(enderecoDataJud("tjto")).toBe("https://api-publica.datajud.cnj.jus.br/api_publica_tjto/_search");
  });
});

describe("tipo do andamento pela movimentação", () => {
  it.each([
    ["Julgamento - Procedência", "sentenca"],
    ["Extinção do processo", "sentenca"],
    ["Decisão interlocutória", "decisao"],
    ["Concessão de liminar", "decisao"],
    ["Mero expediente", "despacho"],
    ["Despacho", "despacho"],
    ["Audiência de conciliação designada", "audiencia"],
    ["Expedição de intimação", "publicacao"],
    ["Disponibilização no Diário da Justiça Eletrônico", "publicacao"],
    ["Juntada de Petição", "protocolo"],
    ["Distribuição", "andamento"],
    ["Conclusão", "andamento"],
  ])("%s → %s", (nome, tipo) => {
    expect(tipoDoMovimento(nome)).toBe(tipo);
  });
});

describe("datas do tribunal", () => {
  it("aceita o formato compacto e o ISO, no fuso do escritório", () => {
    expect(diaDoTribunal("20230115103000")).toBe("2023-01-15");
    expect(diaDoTribunal("2023-03-02T02:30:00.000Z")).toBe("2023-03-01");
    expect(diaDoTribunal("2023-03-02T12:00:00.000Z")).toBe("2023-03-02");
    expect(diaDoTribunal("data ruim")).toBeNull();
    expect(diaDoTribunal(null)).toBeNull();
  });
});

describe("leitura da resposta do DataJud", () => {
  it("capa do registro mais atualizado, assuntos sem repetir e movimentações de todos os graus", () => {
    const r = lerRespostaDataJud(respostaFicticia(), NUMERO);
    expect(r.situacao).toBe("ok");
    if (r.situacao !== "ok") return;
    expect(r.capa).toMatchObject({
      tribunal: "TRF1",
      graus: ["G1", "G2"],
      classe: "Apelação Cível",
      orgao: "5ª Turma",
      assuntos: "Indenização por Dano Moral; Responsabilidade Civil",
      ajuizamento: "2019-08-01",
      sistema: null,
    });
    expect(r.movimentos.map((m) => [m.data, m.tipo, m.descricao])).toEqual([
      ["2018-03-01", "andamento", "[1º grau] Distribuição — sorteio"],
      ["2018-03-05", "despacho", "[1º grau] Mero expediente"],
      ["2019-06-09", "sentenca", "[1º grau] Procedência"],
      ["2024-05-20", "andamento", "[2º grau] Baixa Definitiva"],
    ]);
    // Cada movimentação tem uma identificação estável (não entra de novo na próxima consulta)
    expect(new Set(r.movimentos.map((m) => m.chave)).size).toBe(4);
    expect(lerRespostaDataJud(respostaFicticia(), NUMERO)).toEqual(r);
  });

  it("um grau só: sem o prefixo do grau", () => {
    const json = respostaFicticia();
    json.hits.hits = json.hits.hits.slice(0, 1);
    const r = lerRespostaDataJud(json, NUMERO);
    expect(r.situacao === "ok" && r.movimentos[0].descricao).toBe("Distribuição — sorteio");
  });

  it("sem registro do número: não encontrado; formato estranho: erro", () => {
    expect(lerRespostaDataJud({ hits: { hits: [] } }, NUMERO)).toEqual({ situacao: "nao_encontrado" });
    expect(lerRespostaDataJud({ erro: "x" }, NUMERO).situacao).toBe("erro");
  });
});

function respostaHttp(status: number, corpo: unknown = {}) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

describe("consulta ao DataJud (sem rede: resposta simulada só no teste)", () => {
  it("manda só o número do processo, com a chave no cabeçalho", async () => {
    const buscar = vi.fn(async () => respostaHttp(200, respostaFicticia()));
    const r = await consultarDataJud(NUMERO, "chave-de-teste", buscar as unknown as typeof fetch);
    expect(r.situacao).toBe("ok");
    const [url, init] = buscar.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api-publica.datajud.cnj.jus.br/api_publica_trf1/_search");
    expect((init.headers as Record<string, string>).Authorization).toBe("APIKey chave-de-teste");
    expect(JSON.parse(String(init.body))).toEqual({ size: 20, query: { match: { numeroProcesso: DIGITOS } } });
  });

  it("chave recusada, excesso de consultas, falha do serviço e sem resposta", async () => {
    const com = (status: number) => vi.fn(async () => respostaHttp(status)) as unknown as typeof fetch;
    expect(await consultarDataJud(NUMERO, "x", com(401))).toMatchObject({ situacao: "erro", erro: expect.stringMatching(/recusou a chave/) });
    expect(await consultarDataJud(NUMERO, "x", com(429))).toMatchObject({ situacao: "erro", erro: expect.stringMatching(/Muitas consultas/) });
    expect(await consultarDataJud(NUMERO, "x", com(503))).toMatchObject({ situacao: "erro", erro: expect.stringMatching(/503/) });
    const caiu = vi.fn(async () => {
      throw new Error("timeout");
    }) as unknown as typeof fetch;
    expect(await consultarDataJud(NUMERO, "x", caiu)).toMatchObject({ situacao: "erro", erro: expect.stringMatching(/não respondeu/) });
  });

  it("tribunal fora da API: nem consulta", async () => {
    const buscar = vi.fn();
    const r = await consultarDataJud("0001234-56.2023.1.00.0000", "x", buscar as unknown as typeof fetch);
    expect(r.situacao).toBe("erro");
    expect(buscar).not.toHaveBeenCalled();
  });

  it("teste da chave", async () => {
    expect(await testarChaveDataJud("x", (async () => respostaHttp(200, { hits: { hits: [] } })) as unknown as typeof fetch)).toEqual({ ok: true });
    expect(await testarChaveDataJud("x", (async () => respostaHttp(403)) as unknown as typeof fetch)).toMatchObject({ ok: false, erro: expect.stringMatching(/recusou/) });
  });

  it("grava pelo banco o resultado da consulta (capa e movimentações)", async () => {
    const rpc = vi.fn(async () => ({ data: { novos: 4 }, error: null }));
    const admin = { rpc } as unknown as ClienteAdmin;
    const r = await sincronizarProcesso(admin, { id: "p1", numero: NUMERO }, "x", true, (async () => respostaHttp(200, respostaFicticia())) as unknown as typeof fetch);
    expect(r).toEqual({ situacao: "ok", novos: 4 });
    const [nome, args] = rpc.mock.calls[0] as unknown as [string, { p_processo_id: string; p_dados: { situacao: string; movimentos: unknown[] }; p_notificar: boolean }];
    expect(nome).toBe("adv_datajud_registrar");
    expect(args.p_processo_id).toBe("p1");
    expect(args.p_notificar).toBe(true);
    expect(args.p_dados.situacao).toBe("ok");
    expect(args.p_dados.movimentos).toHaveLength(4);
  });
});

/** Banco de mentira para a conferência diária: configuração, chave cifrada e os processos do escritório. */
function bancoFalso(opcoes: { ativa: boolean; processos: number }) {
  const rpc = vi.fn(async () => ({ data: { novos: 0 }, error: null }));
  const resposta = (tabela: string) => {
    if (tabela === "escritorio_datajud") return { data: { ativa: opcoes.ativa } };
    if (tabela === "escritorio_datajud_segredo") return { data: { chave_cifrada: cifrar("chave-de-teste") } };
    return { data: Array.from({ length: opcoes.processos }, (_, i) => ({ id: `p${i}`, numero: NUMERO, tribunal_consultado_em: null })) };
  };
  const from = (tabela: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "not", "or", "order", "limit"]) q[m] = () => q;
    q.maybeSingle = async () => resposta(tabela);
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve(resposta(tabela)).then(ok);
    return q;
  };
  return { admin: { from, rpc } as unknown as ClienteAdmin, rpc };
}

describe("conferência diária (fila)", () => {
  process.env.CERTIFICADOS_CHAVE ??= Buffer.alloc(32, 7).toString("base64");
  const job = { empresa_id: "e1", payload: { empresa_id: "e1" } } as unknown as Job;
  const prazo = () => ({ prazo: Date.now() + 60_000 });
  afterEach(() => vi.unstubAllGlobals());

  it("desconectada: não consulta nada", async () => {
    const buscar = vi.fn();
    vi.stubGlobal("fetch", buscar);
    const { admin } = bancoFalso({ ativa: false, processos: 3 });
    expect(await executarDataJud(admin, job, prazo())).toEqual({ pulado: "desconectado" });
    expect(buscar).not.toHaveBeenCalled();
  });

  it("DataJud instável: para depois de 3 falhas seguidas e tenta no dia seguinte", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respostaHttp(503)));
    const { admin, rpc } = bancoFalso({ ativa: true, processos: 6 });
    expect(await executarDataJud(admin, job, prazo())).toMatchObject({ consultados: 3, erros: 3, restantes: 3, parada: "DataJud instável" });
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("chave recusada: para na primeira consulta", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respostaHttp(401)));
    const { admin } = bancoFalso({ ativa: true, processos: 4 });
    expect(await executarDataJud(admin, job, prazo())).toMatchObject({ consultados: 1, parada: "chave recusada" });
  });

  it("tudo certo: consulta todos e avisa no sino", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respostaHttp(200, respostaFicticia())));
    const { admin, rpc } = bancoFalso({ ativa: true, processos: 2 });
    expect(await executarDataJud(admin, job, prazo())).toEqual({ consultados: 2, novos: 0, erros: 0, restantes: 0 });
    expect((rpc.mock.calls[0] as unknown as [string, { p_notificar: boolean }])[1].p_notificar).toBe(true);
  });
});
