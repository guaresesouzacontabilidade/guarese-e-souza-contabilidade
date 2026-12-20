import { describe, expect, it } from "vitest";
import { entenderPergunta, PERGUNTAS_EMPRESA } from "@/lib/assistente/intencao";

describe("entenderPergunta", () => {
  it.each([
    ["Quanto faturei este mês?", "faturamento", "mes"],
    ["Quais impostos preciso pagar?", "impostos", "mes"],
    ["Quanto tenho a receber?", "a_receber", "mes"],
    ["Minha empresa está dando lucro?", "lucro", "mes"],
    ["Quanto gastei com funcionários?", "folha", "mes"],
    ["Quais documentos faltam?", "documentos", "mes"],
    ["Quanto falta para atingir o limite do Simples?", "limite_simples", "mes"],
    ["Como estou em comparação com o mês passado?", "comparacao", "mes"],
    ["quanto eu vendi no mês passado", "faturamento", "mes_anterior"],
    ["Qual foi o faturamento do ano?", "faturamento", "ano"],
    ["quanto gastei esse mês", "despesas", "mes"],
    ["qual o saldo no banco", "saldo", "mes"],
    ["quanto tenho pra pagar", "a_pagar", "mes"],
    ["tem alguma guia do DAS vencendo?", "impostos", "mes"],
    ["Quanto falta pra estourar o Simples?", "limite_simples", "mes"],
  ])("%s → %s", (pergunta, intencao, periodo) => {
    expect(entenderPergunta(pergunta)).toEqual({ intencao, periodo });
  });

  it("dúvidas de como usar o portal seguem para o guia", () => {
    expect(entenderPergunta("Como faço para emitir a guia?")).toBeNull();
    expect(entenderPergunta("onde vejo os documentos enviados")).toBeNull();
    expect(entenderPergunta("como cadastro um funcionário")).toBeNull();
    expect(entenderPergunta("trocar a senha")).toBeNull();
  });

  it("todas as perguntas de exemplo são reconhecidas", () => {
    for (const p of PERGUNTAS_EMPRESA) expect(entenderPergunta(p), p).not.toBeNull();
  });
});
