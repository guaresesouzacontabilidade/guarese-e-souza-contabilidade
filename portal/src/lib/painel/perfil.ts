/**
 * Experiência por perfil (Catarinense Tech 2.0): o painel da empresa abre
 * com os atalhos do trabalho de cada pessoa, a partir do papel e das
 * permissões que ela já tem. Não dá acesso a nada novo: só ordena o que a
 * pessoa já pode usar (e ela pode trocar os atalhos quando quiser).
 */
import type { Permissao } from "@/lib/permissoes";

export type PerfilPainel = "contador" | "empresario" | "financeiro" | "vendedor" | "rh" | "gestor" | "geral";

export const ROTULO_PERFIL: Record<PerfilPainel, string> = {
  contador: "Contador",
  empresario: "Empresário",
  financeiro: "Financeiro",
  vendedor: "Vendas",
  rh: "Recursos humanos",
  gestor: "Gestão",
  geral: "Geral",
};

export function perfilDoPainel(papel: string, pode: (p: Permissao) => boolean): PerfilPainel {
  if (papel === "admin" || papel === "equipe") return "contador";
  if (papel === "cliente_titular") return "empresario";
  const vende = pode("gestao.vender");
  const editaFinanceiro = pode("financeiro.editar");
  const rh = pode("rh.gerenciar") || pode("escalas.gerenciar") || pode("rh.tarefas");
  if (vende && !editaFinanceiro) return "vendedor";
  if (editaFinanceiro) return "financeiro";
  if (rh) return "rh";
  if (pode("financeiro.ver")) return "gestor";
  return "geral";
}

/** Ordem dos atalhos de cada perfil (os que a pessoa não pode usar já ficaram de fora). */
export const PRIORIDADE_ATALHOS: Record<PerfilPainel, string[]> = {
  contador: ["documentos", "impostos", "pendencias", "fechamento", "enviar", "solicitacoes", "contador", "financeiro"],
  empresario: ["financeiro", "resultado", "despesa", "receita", "impostos", "calendario", "venda", "nota-servico", "nota-produto", "documentos"],
  financeiro: ["receita", "despesa", "financeiro", "conciliacao", "impostos", "resultado"],
  vendedor: ["venda", "orcamento", "clientes", "produtos", "nota-produto", "nota-servico"],
  rh: ["funcionarios", "escalas", "tarefas", "contador"],
  gestor: ["financeiro", "resultado", "relatorios", "impostos", "documentos"],
  geral: ["nota-servico", "nota-produto", "documentos", "impostos", "financeiro", "enviar", "contador", "venda"],
};

/** Ordena as opções pela prioridade do perfil; as demais vêm depois, na ordem original. */
export function ordenarPorPerfil<T extends { id: string }>(opcoes: T[], perfil: PerfilPainel): T[] {
  const ordem = PRIORIDADE_ATALHOS[perfil];
  const pos = (id: string) => {
    const i = ordem.indexOf(id);
    return i === -1 ? ordem.length : i;
  };
  return opcoes
    .map((o, i) => ({ o, i }))
    .sort((a, b) => pos(a.o.id) - pos(b.o.id) || a.i - b.i)
    .map((x) => x.o);
}
