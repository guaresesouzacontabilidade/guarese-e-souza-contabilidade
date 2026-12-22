/**
 * Quais empresas da carteira já têm cliente usando o portal. Ajuda o escritório
 * a decidir quando ligar os avisos automáticos (Configurações → Lembretes).
 */
export interface AcessoClientes {
  total: number;
  comAcesso: number;
  /** Empresas em que nenhum cliente entrou ainda; `convidada`: o acesso foi criado, mas ninguém entrou. */
  faltam: { id: string; nome: string; convidada: boolean }[];
}

export function resumirAcessoClientes(
  empresas: { id: string; razao_social: string; nome_fantasia: string | null }[],
  /** Vínculos ativos de clientes (titular ou colaborador) com as empresas */
  clientes: { empresa_id: string; perfil: { ativo: boolean; ultimo_acesso_em: string | null } | null }[],
): AcessoClientes {
  const entrou = new Set<string>();
  const convidada = new Set<string>();
  for (const c of clientes) {
    if (!c.perfil?.ativo) continue;
    (c.perfil.ultimo_acesso_em ? entrou : convidada).add(c.empresa_id);
  }
  const faltam = empresas
    .filter((e) => !entrou.has(e.id))
    .map((e) => ({ id: e.id, nome: e.nome_fantasia?.trim() || e.razao_social, convidada: convidada.has(e.id) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return { total: empresas.length, comAcesso: empresas.length - faltam.length, faltam };
}
