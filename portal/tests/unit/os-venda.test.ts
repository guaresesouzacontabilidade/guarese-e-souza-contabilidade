import { describe, expect, it } from "vitest";
import { dadosOsParaEnvio, problemaOsDaVenda, rotuloMeta, totalServicos, type FormaEntrega, type ServicoEscolhido } from "@/lib/os/venda-regras";
import { formatarDuracao, minutosEntre, resumoTempos, rotuloNoPrazo, temposDaLinha, type LinhaTempoVenda } from "@/lib/os/tempos-venda";

const balcao: FormaEntrega = { id: "11111111-1111-4111-8111-111111111111", nome: "Retirada no balcão", pede_endereco: false, meta_minutos: 30, ativa: true, posicao: 1 };
const moto: FormaEntrega = { id: "22222222-2222-4222-8222-222222222222", nome: "Moto", pede_endereco: true, meta_minutos: 120, ativa: true, posicao: 2 };
const servico = (p: Partial<ServicoEscolhido>): ServicoEscolhido => ({ chave: "x", servico_id: null, descricao: "", quantidade: "1", valor: "", ...p });

describe("quadro da OS na venda", () => {
  it("exige a forma de entrega e o endereço quando a forma pede", () => {
    expect(problemaOsDaVenda([balcao, moto], { entrega_forma_id: "", itens: [] })).toBe("Escolha a forma de entrega da OS.");
    expect(problemaOsDaVenda([balcao, moto], { entrega_forma_id: moto.id, entrega_endereco: " ", itens: [] })).toBe("Informe o endereço de entrega (Moto).");
    expect(problemaOsDaVenda([balcao, moto], { entrega_forma_id: balcao.id, itens: [] })).toBeNull();
    expect(problemaOsDaVenda([balcao, moto], { entrega_forma_id: moto.id, entrega_endereco: "Rua A, 10", itens: [] })).toBeNull();
  });

  it("confere os serviços preenchidos e ignora a linha em branco", () => {
    const formas = [balcao];
    const base = { entrega_forma_id: balcao.id };
    expect(problemaOsDaVenda(formas, { ...base, itens: [servico({ quantidade: "" })] })).toBeNull();
    expect(problemaOsDaVenda(formas, { ...base, itens: [servico({ valor: "50" })] })).toBe("Descreva o serviço da OS.");
    expect(problemaOsDaVenda(formas, { ...base, itens: [servico({ descricao: "Montagem", quantidade: "0" })] })).toBe("Confira a quantidade de Montagem.");
    expect(problemaOsDaVenda(formas, { ...base, itens: [servico({ descricao: "Montagem", valor: "10,555" })] })).toBe("Confira o valor de Montagem.");
    expect(problemaOsDaVenda(formas, { ...base, itens: [servico({ descricao: "Montagem", quantidade: "1,5", valor: "1.200,50" })] })).toBeNull();
  });

  it("soma os serviços e manda os números em ponto", () => {
    const itens = [servico({ descricao: "Montagem", quantidade: "2", valor: "35,50" }), servico({ servico_id: balcao.id, descricao: "Corte", quantidade: "1,5", valor: "10" }), servico({})];
    expect(totalServicos(itens).toFixed(2)).toBe("86.00");
    const d = dadosOsParaEnvio({ entrega_forma_id: moto.id, entrega_endereco: "  Rua A  ", observacoes: "Ligar antes", itens });
    expect(d.entrega_endereco).toBe("Rua A");
    expect(d.itens).toEqual([
      { servico_id: "", descricao: "Montagem", quantidade: "2", valor_unitario: "35.5" },
      { servico_id: balcao.id, descricao: "Corte", quantidade: "1.5", valor_unitario: "10" },
    ]);
    expect(dadosOsParaEnvio({ entrega_forma_id: "x", itens: [] }).entrega_forma_id).toBe("");
  });

  it("escreve a meta em palavras", () => {
    expect(rotuloMeta(null)).toBe("sem meta");
    expect(rotuloMeta(30)).toBe("30 min");
    expect(rotuloMeta(120)).toBe("2 h");
    expect(rotuloMeta(90)).toBe("1 h 30 min");
    expect(rotuloMeta(1440)).toBe("1 dia");
    expect(rotuloMeta(3000)).toBe("2 dias e 2 h");
  });
});

const linha = (p: Partial<LinhaTempoVenda>): LinhaTempoVenda => ({
  os_id: "o",
  os_numero: 1,
  etapa: "entregue",
  venda_numero: 10,
  cliente: "Maria",
  vendedor: "Ana",
  entrega_forma: "Moto",
  meta_minutos: 120,
  iniciada_em: "2026-12-10T13:00:00Z",
  finalizada_em: "2026-12-10T13:10:00Z",
  entregue_em: "2026-12-10T14:40:00Z",
  valor_venda: 100,
  ...p,
});

describe("indicador do processo completo", () => {
  it("calcula atendimento, entrega e processo completo de cada venda", () => {
    expect(minutosEntre("2026-12-10T13:00:00Z", "2026-12-10T13:10:30Z")).toBe(10.5);
    expect(temposDaLinha(linha({}))).toEqual({ atendimento: 10, entrega: 90, completo: 100, noPrazo: true });
    // Sem o início, o processo completo conta da venda finalizada
    expect(temposDaLinha(linha({ iniciada_em: null }))).toMatchObject({ atendimento: null, completo: 90 });
    // OS ainda aberta: sem entrega
    expect(temposDaLinha(linha({ etapa: "execucao", entregue_em: null }))).toMatchObject({ entrega: null, completo: null, noPrazo: null });
    expect(temposDaLinha(linha({ entregue_em: "2026-12-10T16:00:00Z" })).noPrazo).toBe(false);
  });

  it("resume por forma de entrega e por vendedor", () => {
    const r = resumoTempos([
      linha({}),
      linha({ entregue_em: "2026-12-10T16:10:00Z", vendedor: "Bruno" }),
      linha({ entrega_forma: "Retirada no balcão", meta_minutos: 30, entregue_em: "2026-12-10T13:30:00Z" }),
      linha({ etapa: "pronta", entregue_em: null, vendedor: null }),
    ]);
    expect(r).toMatchObject({ vendas: 4, entregues: 3, emAberto: 1, noPrazo: 2, comMeta: 3 });
    expect(r.entrega.media).toBe(96.7);
    expect(r.entrega.maior).toBe(180);
    expect(r.porForma.map((g) => `${g.nome}:${g.vendas}:${g.noPrazo}/${g.comMeta}`)).toEqual(["Moto:3:1/2", "Retirada no balcão:1:1/1"]);
    expect(r.porVendedor.map((g) => g.nome)).toEqual(["Ana", "Bruno", "Sem vendedor"]);
  });

  it("formata durações e o prazo", () => {
    expect(formatarDuracao(null)).toBe("—");
    expect(formatarDuracao(8.4)).toBe("8 min");
    expect(formatarDuracao(65)).toBe("1 h 05 min");
    expect(formatarDuracao(3060)).toBe("2 d 3 h");
    expect(rotuloNoPrazo(7, 9)).toBe("7 de 9 (78%)");
    expect(rotuloNoPrazo(0, 0)).toBe("—");
  });
});
