/**
 * Códigos de pagamento lidos do texto do PDF da guia (quando o arquivo traz o
 * texto): a linha digitável e o Pix "copia e cola". Só valem se os dígitos
 * verificadores conferirem — senão o botão de copiar não aparece (nada de
 * código pela metade ou lido errado).
 */

function mod10(num: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    const p = Number(num[i]) * peso;
    soma += p > 9 ? Math.floor(p / 10) + (p % 10) : p;
    peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}

function mod11Arrecadacao(num: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    soma += Number(num[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Linha digitável de arrecadação (48 dígitos: 4 blocos de 11 + dígito), usada em DAS, DARF, GPS e tributos. */
export function validarArrecadacao(linha: string): boolean {
  const d = linha.replace(/\D/g, "");
  if (d.length !== 48 || d[0] !== "8") return false;
  const ident = d[2];
  const dv = ident === "6" || ident === "7" ? mod10 : ident === "8" || ident === "9" ? mod11Arrecadacao : null;
  if (!dv) return false;
  for (let b = 0; b < 4; b++) {
    const bloco = d.slice(b * 12, b * 12 + 11);
    if (dv(bloco) !== Number(d[b * 12 + 11])) return false;
  }
  // Dígito geral (4ª posição do código de barras) sobre os 43 dígitos restantes
  const barras = [0, 1, 2, 3].map((b) => d.slice(b * 12, b * 12 + 11)).join("");
  const semGeral = barras.slice(0, 3) + barras.slice(4);
  return dv(semGeral) === Number(barras[3]);
}

/** Linha digitável de boleto bancário (47 dígitos). */
export function validarBoleto(linha: string): boolean {
  const d = linha.replace(/\D/g, "");
  if (d.length !== 47) return false;
  const campos: [string, string][] = [
    [d.slice(0, 9), d[9]],
    [d.slice(10, 20), d[20]],
    [d.slice(21, 31), d[31]],
  ];
  if (campos.some(([c, v]) => mod10(c) !== Number(v))) return false;
  const barras = d.slice(0, 4) + d[32] + d.slice(33, 47) + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31);
  const semDv = barras.slice(0, 4) + barras.slice(5);
  let soma = 0;
  let peso = 2;
  for (let i = semDv.length - 1; i >= 0; i--) {
    soma += Number(semDv[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const r = 11 - (soma % 11);
  return (r === 0 || r >= 10 ? 1 : r) === Number(barras[4]);
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), o do Pix. */
export function crc16Pix(texto: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(texto, "utf8")) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function validarPix(codigo: string): boolean {
  if (!/^000201/.test(codigo) || !/br\.gov\.bcb\.pix/i.test(codigo) || codigo.length > 512) return false;
  const m = /6304([0-9A-F]{4})$/i.exec(codigo);
  return Boolean(m) && crc16Pix(codigo.slice(0, -4)) === m![1].toUpperCase();
}

const formatarArrecadacao = (d: string) => [0, 1, 2, 3].map((b) => `${d.slice(b * 12, b * 12 + 11)}-${d[b * 12 + 11]}`).join(" ");

export interface CodigosGuia {
  linhaDigitavel: string | null;
  pix: string | null;
}

/** Procura a linha digitável e o Pix copia e cola no texto da guia. */
export function extrairCodigosGuia(texto: string | null | undefined): CodigosGuia {
  const r: CodigosGuia = { linhaDigitavel: null, pix: null };
  if (!texto) return r;
  // Linhas digitáveis: sequências de dígitos com espaços, pontos ou traços
  for (const m of texto.matchAll(/[0-9][0-9 .\-\n]{45,80}[0-9]/g)) {
    const d = m[0].replace(/\D/g, "");
    for (const tam of [48, 47]) {
      for (let i = 0; i + tam <= d.length && !r.linhaDigitavel; i++) {
        const t = d.slice(i, i + tam);
        if (tam === 48 && validarArrecadacao(t)) r.linhaDigitavel = formatarArrecadacao(t);
        else if (tam === 47 && validarBoleto(t)) r.linhaDigitavel = `${t.slice(0, 5)}.${t.slice(5, 10)} ${t.slice(10, 15)}.${t.slice(15, 21)} ${t.slice(21, 26)}.${t.slice(26, 32)} ${t[32]} ${t.slice(33)}`;
      }
    }
    if (r.linhaDigitavel) break;
  }
  // Pix copia e cola (pode vir quebrado em linhas no PDF)
  const corrido = texto.replace(/\s*\n\s*/g, "");
  const p = /000201[\s\S]{20,480}?6304[0-9A-Fa-f]{4}/.exec(corrido);
  if (p && validarPix(p[0])) r.pix = p[0];
  return r;
}
