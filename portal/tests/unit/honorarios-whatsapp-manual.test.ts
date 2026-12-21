import { describe, expect, it } from "vitest";
import { etapaDoDia, linkWhatsapp, numeroWhatsapp, rotuloEtapa, textoWhatsapp, tipoDoWhatsapp } from "@/lib/honorarios/whatsapp-manual";

/** Cobrança pelo WhatsApp do escritório com um clique (dados fictícios). */
const REGUA = [-5, 0, 3, 10, 30];
const VENC = "2027-01-20";

describe("etapa do dia", () => {
  it("sem nada mandado: cobrança nova", () => {
    expect(etapaDoDia(VENC, REGUA, "2027-01-05", [])).toEqual({ etapa: "emissao" });
  });

  it("depois da cobrança nova, o próximo lembrete só no dia da régua", () => {
    const feitos = [{ etapa: "emissao", dias: null, data: "2027-01-05" }];
    expect(etapaDoDia(VENC, REGUA, "2027-01-10", feitos)).toBeNull();
    expect(etapaDoDia(VENC, REGUA, "2027-01-15", feitos)).toEqual({ etapa: "lembrete", dias: -5 });
    expect(etapaDoDia(VENC, REGUA, "2027-01-20", feitos)).toEqual({ etapa: "lembrete", dias: 0 });
  });

  it("lembrete já mandado sai da lista; o atrasado aparece por até 4 dias", () => {
    const feitos = [
      { etapa: "emissao", dias: null, data: "2027-01-05" },
      { etapa: "lembrete", dias: 0, data: "2027-01-20" },
    ];
    expect(etapaDoDia(VENC, REGUA, "2027-01-21", feitos)).toBeNull();
    expect(etapaDoDia(VENC, REGUA, "2027-01-23", feitos)).toEqual({ etapa: "lembrete", dias: 3 });
    expect(etapaDoDia(VENC, REGUA, "2027-01-27", feitos)).toEqual({ etapa: "lembrete", dias: 3 });
    expect(etapaDoDia(VENC, REGUA, "2027-01-28", feitos)).toBeNull();
  });

  it("não volta para etapas mais antigas que a mais recente", () => {
    const feitos = [{ etapa: "emissao", dias: null, data: "2027-01-05" }];
    // dia 23: a etapa +3 é a mais recente; a do vencimento (dia 20) ficou para trás e não é cobrada junto
    expect(etapaDoDia(VENC, REGUA, "2027-01-23", feitos)).toEqual({ etapa: "lembrete", dias: 3 });
  });

  it("um envio avulso depois da data da etapa conta como feito", () => {
    const feitos = [
      { etapa: "emissao", dias: null, data: "2027-01-05" },
      { etapa: "avulso", dias: null, data: "2027-01-20" },
    ];
    expect(etapaDoDia(VENC, REGUA, "2027-01-20", feitos)).toBeNull();
  });

  it("etapas antes da primeira mensagem não são cobradas", () => {
    const feitos = [{ etapa: "emissao", dias: null, data: "2027-01-18" }];
    expect(etapaDoDia(VENC, REGUA, "2027-01-18", feitos)).toBeNull();
  });
});

describe("mensagem", () => {
  it("texto conforme o dia", () => {
    expect(tipoDoWhatsapp("emissao", VENC, "2027-01-05")).toBe("emissao");
    expect(tipoDoWhatsapp("avulso", VENC, "2027-01-05")).toBe("antes");
    expect(tipoDoWhatsapp("lembrete", VENC, "2027-01-20")).toBe("no_dia");
    expect(tipoDoWhatsapp("lembrete", VENC, "2027-01-23")).toBe("atraso");
    expect(tipoDoWhatsapp("emissao", VENC, "2027-02-25")).toBe("formal");
    expect(rotuloEtapa({ etapa: "lembrete", dias: 3 }, VENC, "2027-01-23")).toBe("Lembrete · vencida há 3 dia(s)");
  });

  it("leva o Pix numa linha só e o link de pagamento", () => {
    const t = textoWhatsapp({
      tipo: "emissao",
      mensagensEditadas: null,
      variaveis: { cliente: "Maria Exemplo", descricao: "Honorários contábeis — dezembro/2026", valor: "R$ 500,00", vencimento: "20/01/2027", escritorio: "Escritório Exemplo" },
      pix: "00020126PIXFICTICIO6304ABCD",
      link: "https://portal.exemplo/pagar/abc",
      escritorio: "Escritório Exemplo",
    });
    expect(t).toContain("Olá, Maria Exemplo!");
    expect(t).toContain("R$ 500,00");
    expect(t).toContain("*Pix copia e cola:*\n00020126PIXFICTICIO6304ABCD");
    expect(t).toContain("Ver a cobrança e pagar: https://portal.exemplo/pagar/abc");
  });

  it("número com DDI e link do WhatsApp", () => {
    expect(numeroWhatsapp(null, "(63) 99999-0000")).toBe("5563999990000");
    expect(numeroWhatsapp("5563999990000")).toBe("5563999990000");
    expect(numeroWhatsapp("123", null)).toBeNull();
    expect(linkWhatsapp("5563999990000", "Olá & tchau")).toBe("https://wa.me/5563999990000?text=Ol%C3%A1%20%26%20tchau");
  });
});
