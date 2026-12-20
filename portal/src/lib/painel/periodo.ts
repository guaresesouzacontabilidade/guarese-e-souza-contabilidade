import { somarDias } from "@/lib/competencia";

/** Períodos do painel do empresário (a escolha vai no endereço: ?periodo=30). */
export const PERIODOS = [
  ["hoje", "Hoje"],
  ["7", "7 dias"],
  ["30", "30 dias"],
  ["90", "90 dias"],
  ["ano", "Ano"],
  ["pers", "Personalizado"],
] as const;
export type Periodo = (typeof PERIODOS)[number][0];

export interface FaixaPeriodo {
  periodo: Periodo;
  inicio: string;
  fim: string;
  dias: number;
  /** Mesmo tamanho, logo antes (para comparar). */
  anteriorInicio: string;
  anteriorFim: string;
  /** Como o gráfico divide o período. */
  passo: "dia" | "semana" | "mes";
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Lê o período do endereço (valores fora do esperado voltam para os últimos 30 dias). */
export function lerPeriodo(sp: Record<string, string | string[] | undefined>, hoje: string): FaixaPeriodo {
  const bruto = typeof sp.periodo === "string" ? sp.periodo : "30";
  const periodo: Periodo = PERIODOS.some(([v]) => v === bruto) ? (bruto as Periodo) : "30";
  let inicio: string;
  let fim = hoje;
  if (periodo === "hoje") inicio = hoje;
  else if (periodo === "ano") inicio = `${hoje.slice(0, 4)}-01-01`;
  else if (periodo === "pers") {
    const de = typeof sp.de === "string" && DATA.test(sp.de) ? sp.de : somarDias(hoje, -29);
    const ate = typeof sp.ate === "string" && DATA.test(sp.ate) ? sp.ate : hoje;
    [inicio, fim] = de <= ate ? [de, ate] : [ate, de];
    // Até 400 dias de uma vez (o mesmo limite do banco)
    if (diasEntre(inicio, fim) > 399) inicio = somarDias(fim, -399);
  } else inicio = somarDias(hoje, -(Number(periodo) - 1));
  const dias = diasEntre(inicio, fim) + 1;
  return {
    periodo,
    inicio,
    fim,
    dias,
    anteriorInicio: somarDias(inicio, -dias),
    anteriorFim: somarDias(inicio, -1),
    passo: dias <= 31 ? "dia" : dias <= 120 ? "semana" : "mes",
  };
}

/** Variação sobre o período anterior, só quando há base para comparar. */
export function variacao(atual: number, anterior: number): number | null {
  if (!anterior) return null;
  return Math.round(((atual - anterior) / Math.abs(anterior)) * 100);
}
