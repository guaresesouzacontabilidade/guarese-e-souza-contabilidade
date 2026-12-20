/** Setores das conversas com o escritório (a conversa vai para quem cuida do assunto). */
export const DEPARTAMENTOS = [
  ["contabil", "Contábil"],
  ["fiscal", "Fiscal"],
  ["pessoal", "Departamento pessoal"],
  ["societario", "Societário"],
  ["financeiro", "Financeiro"],
  ["suporte", "Suporte técnico"],
  ["geral", "Atendimento geral"],
] as const;
export type Departamento = (typeof DEPARTAMENTOS)[number][0];

export const ROTULO_DEPARTAMENTO: Record<string, string> = Object.fromEntries(DEPARTAMENTOS);

export function lerDepartamento(v: unknown): Departamento | null {
  return typeof v === "string" && DEPARTAMENTOS.some(([d]) => d === v) ? (v as Departamento) : null;
}
