import Decimal from "decimal.js";
import { lerValorBR } from "@/lib/dinheiro";

/**
 * OS junto com a venda: a forma de entrega (retirada no balcão, moto,
 * caminhão...), o endereço quando a forma pede e os serviços cobrados na OS
 * (marcenaria, auxiliar). Regras usadas no caixa, na página da venda e no
 * servidor (o banco confere tudo de novo).
 */

export interface FormaEntrega {
  id: string;
  nome: string;
  pede_endereco: boolean;
  meta_minutos: number | null;
  ativa: boolean;
  posicao: number;
}

/** Serviço do cadastro das OS para escolher na venda. */
export interface ServicoOsVenda {
  id: string;
  nome: string;
  unidade: string;
  valor_unitario: string;
}

/** Linha de serviço na tela (quantidade e valor como digitados: "1,5"). */
export interface ServicoEscolhido {
  chave: string;
  servico_id: string | null;
  descricao: string;
  quantidade: string;
  valor: string;
}

export interface OsDaVendaEntrada {
  entrega_forma_id: string;
  entrega_endereco?: string | null;
  observacoes?: string | null;
  itens: ServicoEscolhido[];
}

/** Configuração da OS na venda para as telas da Loja. */
export interface OsVendaConfig {
  /** A loja exige OS em toda venda (o caixa não finaliza sem o quadro da OS). */
  obrigatoria: boolean;
  formas: FormaEntrega[];
  servicos: ServicoOsVenda[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function numero(v: string): Decimal | null {
  const t = String(v ?? "").trim();
  if (!t) return null;
  const n = lerValorBR(t);
  return n && n.isFinite() ? n : null;
}

/** Serviço com algo preenchido (linha em branco não conta). */
function preenchido(s: ServicoEscolhido) {
  return Boolean(s.servico_id || s.descricao.trim() || s.valor.trim());
}

/** O que falta no quadro da OS (ou null quando dá para finalizar). */
export function problemaOsDaVenda(formas: FormaEntrega[], e: OsDaVendaEntrada): string | null {
  const forma = formas.find((f) => f.id === e.entrega_forma_id);
  if (!forma) return "Escolha a forma de entrega da OS.";
  if (forma.pede_endereco && !(e.entrega_endereco ?? "").trim()) return `Informe o endereço de entrega (${forma.nome}).`;
  for (const s of e.itens.filter(preenchido)) {
    const nome = s.descricao.trim() || "o serviço";
    if (!s.servico_id && !s.descricao.trim()) return "Descreva o serviço da OS.";
    const q = numero(s.quantidade);
    if (!q || q.lte(0)) return `Confira a quantidade de ${nome}.`;
    const v = s.valor.trim() ? numero(s.valor) : new Decimal(0);
    if (!v || v.lt(0) || !v.equals(v.toDecimalPlaces(2))) return `Confira o valor de ${nome}.`;
  }
  return null;
}

/** Total dos serviços da OS (cobrados na OS, à parte da venda). */
export function totalServicos(itens: ServicoEscolhido[]) {
  return itens.filter(preenchido).reduce((s, x) => {
    const q = numero(x.quantidade);
    const v = numero(x.valor);
    return q && v ? s.plus(q.times(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)) : s;
  }, new Decimal(0));
}

/** Dados para o banco (os_salvar), com os números em ponto. */
export function dadosOsParaEnvio(e: OsDaVendaEntrada) {
  return {
    entrega_forma_id: UUID.test(e.entrega_forma_id) ? e.entrega_forma_id : "",
    entrega_endereco: (e.entrega_endereco ?? "").trim().slice(0, 300),
    observacoes: (e.observacoes ?? "").trim().slice(0, 2000),
    itens: e.itens
      .filter(preenchido)
      .slice(0, 60)
      .map((s) => ({
        servico_id: s.servico_id && UUID.test(s.servico_id) ? s.servico_id : "",
        descricao: s.descricao.trim().slice(0, 200),
        quantidade: numero(s.quantidade)?.toString() ?? "",
        valor_unitario: s.valor.trim() ? (numero(s.valor)?.toString() ?? "x") : "",
      })),
  };
}

/** Meta de tempo da forma de entrega em palavras: "30 min", "2 h", "1 dia". */
export function rotuloMeta(min: number | null | undefined): string {
  if (!min) return "sem meta";
  if (min < 60) return `${min} min`;
  if (min < 1440) return min % 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min` : `${min / 60} h`;
  const d = Math.floor(min / 1440);
  const h = Math.round((min % 1440) / 60);
  return h ? `${d} ${d > 1 ? "dias" : "dia"} e ${h} h` : `${d} ${d > 1 ? "dias" : "dia"}`;
}
