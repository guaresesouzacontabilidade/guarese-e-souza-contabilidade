/** Rótulos e regras simples do escritório de advocacia (usados no servidor e nas telas). */

export const AREAS = {
  civel: "Cível",
  trabalhista: "Trabalhista",
  familia: "Família e sucessões",
  consumidor: "Consumidor",
  previdenciario: "Previdenciário",
  tributario: "Tributário",
  criminal: "Criminal",
  empresarial: "Empresarial",
  administrativo: "Administrativo",
  outra: "Outra",
} as const;
export type Area = keyof typeof AREAS;

export const TIPOS_PROCESSO = { judicial: "Judicial", extrajudicial: "Extrajudicial", administrativo: "Administrativo" } as const;
export const POLOS = { ativo: "Autor (polo ativo)", passivo: "Réu (polo passivo)", terceiro: "Terceiro interessado" } as const;
export const FASES = { inicial: "Inicial (antes de distribuir)", conhecimento: "Conhecimento", recursal: "Recursal", execucao: "Execução / cumprimento", encerrado: "Encerrado" } as const;
export const SITUACOES = { ativo: "Ativo", suspenso: "Suspenso", arquivado: "Arquivado", encerrado: "Encerrado" } as const;
export const TIPOS_ANDAMENTO = {
  andamento: "Andamento",
  despacho: "Despacho",
  decisao: "Decisão",
  sentenca: "Sentença",
  audiencia: "Audiência",
  publicacao: "Publicação / intimação",
  protocolo: "Protocolo",
  nota: "Anotação interna",
} as const;
export const CATEGORIAS_ADVOGADO = { advogado: "Advogado(a)", estagiario: "Estagiário(a)", colaborador: "Colaborador(a)" } as const;
export const CATEGORIAS_DOCUMENTO = {
  contratacao: "Contratação",
  peticao: "Petições",
  recurso: "Recursos",
  extrajudicial: "Extrajudiciais",
  cliente: "Para o cliente",
  outro: "Outros",
} as const;
export type CategoriaDocumento = keyof typeof CATEGORIAS_DOCUMENTO;

export const ESTADOS_CIVIS = {
  solteiro: "Solteiro(a)",
  casado: "Casado(a)",
  divorciado: "Divorciado(a)",
  viuvo: "Viúvo(a)",
  separado: "Separado(a) judicialmente",
  uniao_estavel: "Em união estável",
} as const;
export type EstadoCivil = keyof typeof ESTADOS_CIVIS;

export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

// -----------------------------------------------------------------------------
// Número único do processo (Res. CNJ nº 65/2008): NNNNNNN-DD.AAAA.J.TR.OOOO
// -----------------------------------------------------------------------------

/** Só os dígitos do número digitado. */
export function digitosCnj(numero: string | null | undefined): string {
  return String(numero ?? "").replace(/\D/g, "");
}

/** Dígito verificador conferido pelo módulo 97 (ISO 7064), como na resolução do CNJ. */
export function cnjValido(numero: string | null | undefined): boolean {
  const d = digitosCnj(numero);
  if (!/^\d{20}$/.test(d)) return false;
  const base = BigInt(d.slice(0, 7) + d.slice(9, 20) + "00");
  const dv = 98n - (base % 97n);
  return dv === BigInt(d.slice(7, 9));
}

/** "00008323520184013202" → "0000832-35.2018.4.01.3202" (incompleto: devolve como veio). */
export function formatarCnj(numero: string | null | undefined): string {
  const d = digitosCnj(numero);
  if (d.length !== 20) return String(numero ?? "");
  return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16, 20)}`;
}

/** Segmento do Judiciário pelo dígito J do número (para mostrar ao lado do número). */
export function segmentoCnj(numero: string | null | undefined): string | null {
  const d = digitosCnj(numero);
  if (d.length !== 20) return null;
  const segmentos: Record<string, string> = {
    "1": "STF",
    "2": "CNJ",
    "3": "STJ",
    "4": "Justiça Federal",
    "5": "Justiça do Trabalho",
    "6": "Justiça Eleitoral",
    "7": "Justiça Militar da União",
    "8": "Justiça Estadual",
    "9": "Justiça Militar Estadual",
  };
  return segmentos[d[13]] ?? null;
}

/** "Processo 0000832-35.2018.4.01.3202" ou o título, para listas e documentos. */
export function rotuloProcesso(p: { numero: string | null; titulo: string }): string {
  return p.numero ? `${formatarCnj(p.numero)} — ${p.titulo}` : p.titulo;
}

/** OAB no formato usado nas peças: "OAB/TO nº 1.234" (o sufixo de inscrição suplementar fica: "12.345-A"). */
export function formatarOab(numero: string | null | undefined, uf: string | null | undefined): string {
  if (!numero || !uf) return "";
  const m = /^(\d+)([A-Z]?)$/.exec(numero);
  if (!m) return `OAB/${uf} nº ${numero}`;
  const n = m[1].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `OAB/${uf} nº ${n}${m[2] ? `-${m[2]}` : ""}`;
}
