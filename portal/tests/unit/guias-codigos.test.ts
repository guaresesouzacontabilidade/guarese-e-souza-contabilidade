import { describe, expect, it } from "vitest";
import { crc16Pix, extrairCodigosGuia, validarArrecadacao, validarPix } from "@/lib/guias/codigos";

// Monta uma linha digitável de arrecadação válida (mesma regra do banco) para testar a leitura
function mod11(num: string) {
  let s = 0;
  let p = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    s += Number(num[i]) * p;
    p = p === 9 ? 2 : p + 1;
  }
  const r = s % 11;
  return r < 2 ? 0 : 11 - r;
}
function linhaValida(base43: string) {
  const geral = mod11(base43);
  const barras = base43.slice(0, 3) + geral + base43.slice(3);
  return [0, 1, 2, 3].map((b) => barras.slice(b * 11, b * 11 + 11) + mod11(barras.slice(b * 11, b * 11 + 11))).join("");
}

describe("códigos de pagamento da guia", () => {
  const linha = linhaValida("858" + "0000001842" + "37" + "0385" + "07202612345678901" + "2026111");

  it("valida a linha digitável de arrecadação (módulo 11) e recusa um dígito trocado", () => {
    expect(linha).toHaveLength(48);
    expect(validarArrecadacao(linha)).toBe(true);
    const errada = linha.slice(0, 20) + ((Number(linha[20]) + 1) % 10) + linha.slice(21);
    expect(validarArrecadacao(errada)).toBe(false);
  });

  it("acha a linha no texto do PDF, com espaços e traços", () => {
    const texto = `DAS\nPagável até 23/11/2026\n${[0, 1, 2, 3].map((b) => `${linha.slice(b * 12, b * 12 + 11)}-${linha[b * 12 + 11]}`).join(" ")}\nValor R$ 1.842,37`;
    expect(extrairCodigosGuia(texto).linhaDigitavel?.replace(/\D/g, "")).toBe(linha);
  });

  it("Pix copia e cola só com o CRC certo", () => {
    const corpo = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865406100.005802BR5913RECEITA FED6008BRASILIA62070503***6304";
    const pix = corpo + crc16Pix(corpo);
    expect(validarPix(pix)).toBe(true);
    expect(validarPix(corpo + "0000")).toBe(false);
    expect(extrairCodigosGuia(`Pix:\n${pix.slice(0, 60)}\n${pix.slice(60)}`).pix).toBe(pix);
  });

  it("sem código no texto, não inventa", () => {
    expect(extrairCodigosGuia("DOCUMENTO FICTÍCIO\nValor R$ 1.842,37")).toEqual({ linhaDigitavel: null, pix: null });
  });
});
