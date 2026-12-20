import { somarMeses } from "@/lib/competencia";
import { receitaDoMes, type DadosPrevisao } from "./previsao";

export interface LimiteSimples {
  /** Receita do ano até a competência (inclusive). */
  acumulado: number;
  /** Receita dos 12 meses até a competência (RBT12). */
  rbt12: number;
  /** Receita do ano projetada no ritmo atual. */
  projecao: number;
  /** Meses do ano considerados. */
  meses: number;
}

/**
 * Acompanhamento do limite do Simples pela receita das notas (ou a informada
 * ao escritório), mês a mês, até a competência fechada. É uma estimativa: o
 * enquadramento oficial é conferido pelo escritório.
 */
export function calcularLimiteSimples(d: DadosPrevisao, comp: string): LimiteSimples {
  const ano = comp.slice(0, 4);
  const meses = Number(comp.slice(5, 7));
  const valor = (c: string) => receitaDoMes(d.meses.find((m) => m.competencia.slice(0, 7) === c.slice(0, 7))).total.toNumber();
  const acumulado = Array.from({ length: meses }, (_, i) => valor(`${ano}-${String(i + 1).padStart(2, "0")}-01`)).reduce((s, v) => s + v, 0);
  const rbt12 = Array.from({ length: 12 }, (_, i) => valor(somarMeses(comp, -i))).reduce((s, v) => s + v, 0);
  return { acumulado, rbt12, projecao: (acumulado / meses) * 12, meses };
}
