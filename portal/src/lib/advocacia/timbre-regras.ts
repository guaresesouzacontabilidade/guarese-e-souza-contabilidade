/**
 * Regras do papel timbrado usadas no servidor e na tela (margens em milímetros,
 * a partir das bordas da folha A4).
 */

export interface Margens {
  sup: number;
  inf: number;
  esq: number;
  dir: number;
}

export const MARGENS_PADRAO: Margens = { sup: 45, inf: 30, esq: 25, dir: 20 };
/** Limites de cada margem (mm), os mesmos do banco. */
export const LIMITES_MARGEM: Record<keyof Margens, [number, number]> = { sup: [10, 100], inf: [10, 100], esq: [10, 60], dir: [10, 60] };

export const ROTULO_MARGEM: Record<keyof Margens, string> = { sup: "de cima", inf: "de baixo", esq: "da esquerda", dir: "da direita" };

/**
 * Arquivo enviado: até 1,9 MB (o limite dos formulários é 2 MB). O PDF do Word
 * costuma ter bem menos; a imagem grande é reduzida no navegador antes de enviar.
 */
export const TIMBRE_MAX_ENVIO = Math.floor(1.9 * 1024 * 1024);

export function mmParaPontos(mm: number) {
  return (mm * 72) / 25.4;
}

/** Margens válidas (números, dentro dos limites e sobrando espaço para o texto) ou o motivo. */
export function conferirMargens(m: Margens): string | null {
  for (const chave of Object.keys(LIMITES_MARGEM) as (keyof Margens)[]) {
    const [min, max] = LIMITES_MARGEM[chave];
    const v = m[chave];
    if (!Number.isFinite(v) || v < min || v > max) return `A margem ${ROTULO_MARGEM[chave]} deve ficar entre ${min / 10} e ${max / 10} cm.`;
  }
  if (m.sup + m.inf > 200) return "As margens de cima e de baixo, somadas, passam de 20 cm: não sobra espaço para o texto.";
  if (m.esq + m.dir > 120) return "As margens dos lados, somadas, passam de 12 cm: não sobra espaço para o texto.";
  return null;
}
