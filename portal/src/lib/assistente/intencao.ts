/**
 * Perguntas sobre a empresa que o Assist responde com os números do portal
 * (sem IA): reconhece o assunto pelas palavras da pergunta. Quando não
 * reconhece, a dúvida segue para a busca no guia de uso.
 */

export type Intencao =
  | "limite_simples"
  | "comparacao"
  | "folha"
  | "impostos"
  | "a_receber"
  | "a_pagar"
  | "lucro"
  | "faturamento"
  | "despesas"
  | "saldo"
  | "documentos";

export type PeriodoPergunta = "mes" | "mes_anterior" | "ano";

export interface PerguntaEntendida {
  intencao: Intencao;
  periodo: PeriodoPergunta;
}

/** Minúsculas, sem acentos e com espaços simples. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9%$ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// A ordem importa: o primeiro assunto que casar vence.
const REGRAS: [Intencao, RegExp][] = [
  ["limite_simples", /\b(limite|sublimite|teto|estourar|desenquadr)\w*.*\bsimples\b|\bsimples\b.*\b(limite|sublimite|teto)\b/],
  ["comparacao", /\bcompar\w*|\b(como estou|como (esta|vai) a empresa)\b.*\b(mes|ano)\b|\bem relacao ao mes\b|\bversus\b|\bvs\b/],
  ["folha", /\b(funcionari\w*|empregad\w*|folha|salari\w*|pro labore|prolabore|encargos?|colaborador\w*)\b/],
  ["impostos", /\b(impost\w*|guias?|das|darf|gps|fgts|tribut\w*|icms|iss|pis|cofins)\b/],
  ["a_receber", /\b(a receber|tenho (para|pra) receber|vou receber|me devem|estao me devendo|devendo pra mim|clientes devem|fiado|inadimpl\w*)\b/],
  ["a_pagar", /\b(a pagar|contas (para|pra) pagar|tenho (para|pra) pagar|preciso pagar|vou pagar|devo)\b/],
  ["lucro", /\b(lucr\w*|prejuizo|resultado|dando dinheiro|ganhando dinheiro|margem)\b/],
  ["faturamento", /\b(fatur\w*|vend(i|emos|eu|as|a)|receita\w*|quanto entrou|entrou de dinheiro)\b/],
  ["despesas", /\b(gast\w*|despes\w*|paguei|saiu de dinheiro|quanto saiu|custos?)\b/],
  ["saldo", /\b(saldo|quanto (eu )?tenho (no|em|na) (banco|caixa|conta)|dinheiro em caixa|quanto tem (no|em) caixa)\b/],
  ["documentos", /\b(document\w*|pendenc\w*|falta(m)? (enviar|mandar|entregar)|o que falta|preciso (enviar|mandar))\b/],
];

/** Reconhece o assunto e o período da pergunta, ou devolve null. */
export function entenderPergunta(pergunta: string): PerguntaEntendida | null {
  const t = normalizar(pergunta);
  if (t.length < 3) return null;
  // "Como faço para emitir a guia?" é dúvida de uso do portal, não de números
  if (/\b(como (eu )?(faco|faz|emito|envio|mando|cadastro|lanco|baixo|abro|gero|imprimo|pago)|onde (fica|vejo|encontro|acho)|passo a passo|tutorial)\b/.test(t)) return null;
  const achada = REGRAS.find(([, re]) => re.test(t));
  if (!achada) return null;
  const intencao = achada[0];
  let periodo: PeriodoPergunta = "mes";
  if (intencao !== "comparacao") {
    if (/\b(mes passado|mes anterior|ultimo mes)\b/.test(t)) periodo = "mes_anterior";
    else if (/\b(este ano|esse ano|no ano|do ano|neste ano|nesse ano|anual|ate agora no ano)\b/.test(t)) periodo = "ano";
  }
  return { intencao, periodo };
}

/** As perguntas de exemplo mostradas no Assist quando há uma empresa aberta. */
export const PERGUNTAS_EMPRESA = [
  "Quanto faturei este mês?",
  "Quais impostos preciso pagar?",
  "Quanto tenho a receber?",
  "Minha empresa está dando lucro?",
  "Quanto gastei com funcionários?",
  "Quais documentos faltam?",
  "Quanto falta para o limite do Simples?",
  "Como estou em comparação com o mês passado?",
] as const;
