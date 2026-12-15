import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { aplicarBusca } from "@/lib/busca";
import { dec, type Decimal } from "@/lib/dinheiro";
import { FORMAS_PAGAMENTO, ORDEM_FORMAS, type FormaPagamento } from "@/lib/gestao/rotulos";

type Cliente = SupabaseClient<Database>;
type Parametros = Record<string, string | string[] | undefined>;

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export const SITUACOES_VENDA: Record<string, { rotulo: string; variante: "sucesso" | "perigo" | "info" | "neutro" }> = {
  concluida: { rotulo: "Concluída", variante: "sucesso" },
  cancelada: { rotulo: "Cancelada", variante: "perigo" },
  aberto: { rotulo: "Em aberto", variante: "info" },
  convertido: { rotulo: "Virou venda", variante: "neutro" },
};

export interface FiltroVendas {
  tipo: "venda" | "orcamento";
  inicio: string;
  fim: string;
  status: string;
  busca: string;
  /** Vendas com pelo menos uma parte paga nessa forma (só em vendas). */
  forma: FormaPagamento | null;
}

/** Lê os filtros da lista de vendas (mesmos da tela e dos arquivos baixados). */
export function lerFiltroVendas(sp: Parametros, hoje: string): FiltroVendas {
  const tipo = sp.tipo === "orcamento" ? "orcamento" : "venda";
  const inicio = typeof sp.de === "string" && DATA.test(sp.de) ? sp.de : hoje.slice(0, 8) + "01";
  const fim = typeof sp.ate === "string" && DATA.test(sp.ate) ? sp.ate : hoje;
  const validas = tipo === "venda" ? ["concluida", "cancelada"] : ["aberto", "convertido", "cancelada"];
  const status = typeof sp.status === "string" && validas.includes(sp.status) ? sp.status : "";
  const busca = typeof sp.q === "string" ? sp.q.trim() : "";
  const forma = tipo === "venda" && typeof sp.forma === "string" && (ORDEM_FORMAS as string[]).includes(sp.forma) ? (sp.forma as FormaPagamento) : null;
  return { tipo, inicio, fim, status, busca, forma };
}

/** Parâmetros de endereço que repetem o filtro (para links e arquivos). */
export function parametrosDoFiltro(f: FiltroVendas): Record<string, string | null> {
  return { tipo: f.tipo === "orcamento" ? "orcamento" : null, de: f.inicio, ate: f.fim, status: f.status || null, q: f.busca || null, forma: f.forma };
}

/** Consulta da lista (o banco só entrega as vendas da empresa a quem tem acesso). */
export function consultaVendas(supabase: Cliente, empresaId: string, f: FiltroVendas) {
  let q = supabase
    .from("vendas")
    .select("id, numero, status, data, validade, cliente_nome, total, nfe_emissao_id, origem, venda_pagamentos(forma, forma_nome, valor), filtro_forma:venda_pagamentos(forma)", { count: "exact" })
    .eq("empresa_id", empresaId)
    .eq("tipo", f.tipo)
    .gte("data", f.inicio)
    .lte("data", f.fim)
    .order("numero", { ascending: false });
  if (f.status) q = q.eq("status", f.status);
  // Só as vendas com alguma parte paga nessa forma (a lista de pagamentos mostrada continua completa)
  if (f.forma) q = q.eq("filtro_forma.forma", f.forma).not("filtro_forma", "is", null);
  // Número curto é o número da venda; o resto busca cliente, CPF/CNPJ e telefone
  return /^\d{1,6}$/.test(f.busca) ? q.eq("numero", Number(f.busca)) : aplicarBusca(q, f.busca);
}

/** Vendas concluídas do período, para os totais (independe da forma, situação e busca escolhidas). */
export function consultaPeriodo(supabase: Cliente, empresaId: string, f: FiltroVendas) {
  return supabase
    .from("vendas")
    .select("total, venda_pagamentos(forma, valor)")
    .eq("empresa_id", empresaId)
    .eq("tipo", "venda")
    .eq("status", "concluida")
    .gte("data", f.inicio)
    .lte("data", f.fim)
    .limit(20000);
}

/** Nomes das formas usadas na venda (ex.: "Pix Sicredi + Dinheiro"). */
export function pagamentosDaVenda(pagamentos: { forma: string; forma_nome?: string | null }[]): string {
  return [...new Set(pagamentos.map((p) => p.forma_nome || FORMAS_PAGAMENTO[p.forma as FormaPagamento] || p.forma))].join(" + ");
}

export interface TotalForma {
  forma: FormaPagamento;
  valor: Decimal;
  vendas: number;
}

/** Total do período em cada forma (venda dividida conta em cada forma usada). */
export function totaisPorForma(periodo: { venda_pagamentos: { forma: string; valor: number | string }[] }[], incluir: FormaPagamento | null = null): TotalForma[] {
  return ORDEM_FORMAS.map((forma) => {
    let valor = dec(0);
    let vendas = 0;
    for (const v of periodo) {
      const partes = v.venda_pagamentos.filter((p) => p.forma === forma);
      if (!partes.length) continue;
      vendas++;
      for (const p of partes) valor = valor.plus(dec(p.valor));
    }
    return { forma, valor, vendas };
  }).filter((x) => x.vendas > 0 || x.forma === incluir);
}
