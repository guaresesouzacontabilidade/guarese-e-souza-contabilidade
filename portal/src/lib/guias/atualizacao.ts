import Decimal from "decimal.js";
import { calcularEncargos, mesesEntre, type EncargosDar } from "@/lib/dar-mt/encargos";
import type { ValorEntrada } from "@/lib/dinheiro";

/**
 * Guia de imposto vencida: o valor para pagar numa data, com multa e juros.
 *
 * Tributos federais (DAS do Simples, DAS-MEI, DARF, inclusive o da DCTFWeb, e
 * GPS) seguem a Lei 9.430/1996, art. 61 (aplicada ao Simples pela LC 123/2006,
 * art. 35, e ao INSS pela Lei 8.212/1991, art. 35):
 *  - multa de mora: 0,33% por dia de atraso, contada do dia seguinte ao
 *    vencimento até o dia do pagamento, limitada a 20%;
 *  - juros de mora: taxa SELIC acumulada mensal do mês seguinte ao do
 *    vencimento até o mês anterior ao do pagamento, mais 1% no mês do
 *    pagamento (pago no mesmo mês do vencimento: só a multa).
 *
 * FGTS, ICMS, ISS e outras guias têm regras próprias (estado, município,
 * FGTS Digital): o portal não estima, e o escritório recalcula no sistema
 * oficial. Em qualquer caso, o valor é uma estimativa: para pagar, é preciso
 * a guia nova emitida pelo sistema oficial (a guia vencida não é aceita).
 */

export type TipoGuia = "das" | "darf" | "gps" | "fgts" | "estadual" | "municipal" | "outro";

export const ROTULO_TIPO_GUIA: Record<TipoGuia, string> = {
  das: "DAS (Simples Nacional)",
  darf: "DARF (tributos federais)",
  gps: "GPS (INSS)",
  fgts: "FGTS",
  estadual: "Guia estadual (ICMS)",
  municipal: "Guia municipal (ISS)",
  outro: "Outra guia",
};

const FEDERAIS: readonly TipoGuia[] = ["das", "darf", "gps"];
export const MULTA_DIA_FEDERAL = "0.33";

function sem(t: string) {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

/** Tipo da guia pelo título (e, se precisar, pelo texto lido do arquivo). */
export function tipoDaGuia(titulo: string, texto?: string | null): TipoGuia {
  for (const fonte of [titulo, texto ?? ""]) {
    const t = sem(fonte);
    if (!t.trim()) continue;
    if (/\bFGTS\b/.test(t)) return "fgts";
    if (/\bDAS\b|DAS-?MEI|SIMPLES NACIONAL|DOCUMENTO DE ARRECADACAO DO SIMPLES/.test(t)) return "das";
    if (/\bDARF\b|DCTFWEB|RECEITAS FEDERAIS|\bIRPJ\b|\bCSLL\b|\bIRRF\b|\bPIS\b|\bCOFINS\b/.test(t)) return "darf";
    if (/\bGPS\b|GUIA DA PREVIDENCIA/.test(t)) return "gps";
    if (/\bICMS\b|\bDARE\b|\bDAE\b|\bGNRE\b|\bDAR\b|SEFAZ/.test(t)) return "estadual";
    if (/\bISS\b|\bISSQN\b|\bDAM\b|PREFEITURA|MUNICIPAL/.test(t)) return "municipal";
  }
  return "outro";
}

export function guiaFederal(tipo: TipoGuia) {
  return FEDERAIS.includes(tipo);
}

/** Meses de SELIC necessários para pagar na data (AAAA-MM). */
export function mesesSelicNecessarios(vencimento: string, pagamento: string): string[] {
  if (pagamento.slice(0, 7) <= vencimento.slice(0, 7)) return [];
  return mesesEntre(vencimento, pagamento);
}

export type Estimativa =
  | { ok: true; tipo: TipoGuia; pagamento: string; encargos: EncargosDar }
  | { ok: false; tipo: TipoGuia; motivo: string };

/** Valor atualizado para pagar em `pagamento` (AAAA-MM-DD). */
export function estimarAtualizacao(entrada: {
  titulo: string;
  texto?: string | null;
  principal: ValorEntrada | null;
  vencimento: string;
  pagamento: string;
  selic: Record<string, ValorEntrada>;
}): Estimativa {
  const tipo = tipoDaGuia(entrada.titulo, entrada.texto);
  if (!guiaFederal(tipo)) {
    return { ok: false, tipo, motivo: `${ROTULO_TIPO_GUIA[tipo]}: as regras de multa e juros são próprias${tipo === "fgts" ? " do FGTS Digital" : tipo === "estadual" ? " de cada estado" : tipo === "municipal" ? " de cada município" : ""}; o escritório recalcula no sistema oficial.` };
  }
  if (entrada.principal == null || new Decimal(String(entrada.principal)).lte(0)) return { ok: false, tipo, motivo: "A guia não tem o valor informado no portal." };
  if (entrada.pagamento <= entrada.vencimento) return { ok: false, tipo, motivo: "A guia ainda não venceu." };
  const faltando = mesesSelicNecessarios(entrada.vencimento, entrada.pagamento).filter((m) => entrada.selic[m] == null);
  if (faltando.length) {
    const m = faltando[faltando.length - 1];
    return { ok: false, tipo, motivo: `A taxa SELIC de ${m.slice(5, 7)}/${m.slice(0, 4)} ainda não foi publicada pelo Banco Central; a estimativa volta assim que sair.` };
  }
  const encargos = calcularEncargos({ principal: entrada.principal, vencimento: entrada.vencimento, pagamento: entrada.pagamento, selic: entrada.selic, multaDia: MULTA_DIA_FEDERAL });
  return { ok: true, tipo, pagamento: entrada.pagamento, encargos };
}
