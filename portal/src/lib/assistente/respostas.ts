import "server-only";
import type { ContextoEmpresa } from "@/lib/auth/sessao";
import { competenciaAtual, hojeISO, somarDias, somarMeses, ultimoDiaDoMes } from "@/lib/competencia";
import { formatarCompetencia, formatarData } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";
import type { DadosPrevisao } from "@/lib/calculos/previsao";
import { calcularLimiteSimples } from "@/lib/calculos/limite-simples";
import { SIMPLES } from "@/lib/calculos/tabelas";
import { variacao } from "@/lib/painel/periodo";
import type { Intencao, PerguntaEntendida, PeriodoPergunta } from "./intencao";

export interface LinhaDado {
  rotulo: string;
  valor: string;
  detalhe?: string;
  tom?: "perigo" | "alerta" | "sucesso";
}

/** Resposta calculada pelo portal com os dados da empresa (sem IA). */
export interface RespostaDados {
  assunto: Intencao;
  titulo: string;
  /** Frase direta que responde à pergunta. */
  resumo: string;
  linhas: LinhaDado[];
  /** Período considerado (ex.: "01/12/2026 a 20/12/2026"). */
  periodo: string | null;
  /** De onde vêm os números. */
  fonte: string;
  limitacoes: string[];
  atalhos: { rotulo: string; href: string }[];
  /** false quando falta acesso ou não há dados para responder. */
  disponivel: boolean;
}

interface Faixa {
  inicio: string;
  fim: string;
  nome: string;
  rotulo: string;
}

const moeda = (v: number) => formatarMoeda(v);
const pct = (v: number | null) => (v == null ? undefined : `${v > 0 ? "+" : ""}${v}% sobre o período anterior`);

function faixaDe(periodo: PeriodoPergunta, hoje: string): Faixa {
  const mes = competenciaAtual();
  if (periodo === "mes_anterior") {
    const ant = somarMeses(mes, -1);
    return { inicio: ant, fim: ultimoDiaDoMes(ant), nome: formatarCompetencia(ant, true), rotulo: `${formatarData(ant)} a ${formatarData(ultimoDiaDoMes(ant))}` };
  }
  if (periodo === "ano") {
    const ini = `${hoje.slice(0, 4)}-01-01`;
    return { inicio: ini, fim: hoje, nome: `${hoje.slice(0, 4)} (até hoje)`, rotulo: `${formatarData(ini)} a ${formatarData(hoje)}` };
  }
  return { inicio: mes, fim: hoje, nome: `${formatarCompetencia(mes, true)} (até hoje)`, rotulo: `${formatarData(mes)} a ${formatarData(hoje)}` };
}

interface Periodo {
  entradas: number;
  saidas: number;
  receitas: number;
  despesas: number;
  notas_saida: number;
  qtd_notas: number;
  qtd_lancamentos: number;
}

async function periodo(ctx: ContextoEmpresa, empresaId: string, inicio: string, fim: string): Promise<Periodo | null> {
  const { data, error } = await ctx.supabase.rpc("painel_empresa_periodo", { p_empresa_id: empresaId, p_inicio: inicio, p_fim: fim, p_passo: "mes" });
  if (error || !data) return null;
  const d = data as Record<string, unknown>;
  const n = (k: string) => Number(d[k] ?? 0);
  return { entradas: n("entradas"), saidas: n("saidas"), receitas: n("receitas"), despesas: n("despesas"), notas_saida: n("notas_saida"), qtd_notas: n("qtd_notas"), qtd_lancamentos: n("qtd_lancamentos") };
}

type Titulos = Record<"vencido" | "hoje" | "d7" | "d30" | "futuro" | "total", { total: number; qtd: number }>;

function indisponivel(assunto: Intencao, titulo: string, motivo: string, fonte: string, atalhos: RespostaDados["atalhos"] = []): RespostaDados {
  return { assunto, titulo, resumo: motivo, linhas: [], periodo: null, fonte, limitacoes: [], atalhos, disponivel: false };
}

/**
 * Responde à pergunta com os números da empresa ativa, pelas regras de acesso
 * de quem pergunta (o banco também confere). `permitido` diz se a pessoa pode
 * abrir uma tela (o mesmo menu que ela vê); só esses atalhos aparecem.
 */
export async function responderComDados(ctx: ContextoEmpresa, empresaId: string, p: PerguntaEntendida, permitido: (href: string) => boolean): Promise<RespostaDados> {
  const base = `/e/${empresaId}`;
  const f = `${base}/financeiro`;
  const hoje = hojeISO();
  const desligada = (x: string) => ctx.acesso.ferramentas_desligadas.includes(x);
  const verFin = ctx.pode("financeiro.ver") && !desligada("financeiro");
  const verDocs = ctx.pode("documentos.ver");
  const verNotas = verDocs || ctx.pode("financeiro.ver");
  const atalhos = (lista: [string, string][]) => lista.filter(([, h]) => permitido(h)).map(([rotulo, href]) => ({ rotulo, href }));
  const semFin = (assunto: Intencao, titulo: string) => indisponivel(assunto, titulo, "Seu acesso não inclui o financeiro desta empresa, por isso não consigo responder com números.", "Financeiro do portal");
  const fx = faixaDe(p.periodo, hoje);
  const mesAberto = p.periodo !== "mes_anterior";

  switch (p.intencao) {
    case "faturamento": {
      const titulo = `Faturamento de ${fx.nome}`;
      if (!verNotas && !verFin) return indisponivel("faturamento", titulo, "Seu acesso não inclui as notas fiscais nem o financeiro desta empresa.", "Notas fiscais e financeiro");
      const d = await periodo(ctx, empresaId, fx.inicio, fx.fim);
      if (!d) return indisponivel("faturamento", titulo, "Não consegui ler os números agora. Tente de novo em instantes.", "Notas fiscais e financeiro");
      const linhas: LinhaDado[] = [];
      if (verNotas) linhas.push({ rotulo: "Notas fiscais de saída emitidas", valor: moeda(d.notas_saida), detalhe: `${d.qtd_notas} nota(s)` });
      if (verFin) {
        linhas.push({ rotulo: "Receitas lançadas no financeiro", valor: moeda(d.receitas) });
        linhas.push({ rotulo: "Recebido em caixa e bancos", valor: moeda(d.entradas) });
      }
      const principal = verNotas && d.notas_saida > 0 ? { v: d.notas_saida, o: "em notas fiscais" } : verFin && d.receitas > 0 ? { v: d.receitas, o: "em receitas lançadas no financeiro" } : null;
      return {
        assunto: "faturamento",
        titulo,
        resumo: principal ? `Você faturou ${moeda(principal.v)} ${principal.o} em ${fx.nome}.` : `Não há notas de saída${verFin ? " nem receitas lançadas" : ""} em ${fx.nome}.`,
        linhas,
        periodo: fx.rotulo,
        fonte: verFin ? "Notas fiscais de saída registradas no portal e lançamentos confirmados do financeiro." : "Notas fiscais de saída registradas no portal.",
        limitacoes: [
          "Notas canceladas ficam de fora.",
          verFin ? "Vendas sem nota só contam se estiverem lançadas no financeiro." : "Vendas sem nota não aparecem.",
          ...(mesAberto ? ["O período ainda não terminou."] : []),
        ],
        atalhos: atalhos([
          ["Relatório de notas", `${base}/relatorio-notas`],
          ["Financeiro", f],
        ]),
        disponivel: true,
      };
    }

    case "impostos": {
      const titulo = "Impostos a pagar";
      if (!verDocs) return indisponivel("impostos", titulo, "Seu acesso não inclui os documentos desta empresa, onde ficam as guias de impostos.", "Guias publicadas pelo escritório");
      const { data } = await ctx.supabase
        .from("documentos")
        .select("titulo, competencia, vencimento, valor, pagamento:guia_pagamentos!guia_pagamentos_guia_fk(pago_em)")
        .eq("empresa_id", empresaId)
        .eq("direcao", "escritorio")
        .eq("categoria_codigo", "esc_guia")
        .not("publicado_em", "is", null)
        .is("excluido_em", null)
        .not("vencimento", "is", null)
        .gte("vencimento", somarDias(hoje, -180))
        .order("vencimento")
        .limit(200);
      const abertas = (data ?? []).filter((g) => !(Array.isArray(g.pagamento) ? g.pagamento.length : g.pagamento));
      const vencidas = abertas.filter((g) => g.vencimento! < hoje);
      const aVencer = abertas.filter((g) => g.vencimento! >= hoje);
      const soma = (l: typeof abertas) => l.reduce((s, g) => s + Number(g.valor ?? 0), 0);
      const semValor = abertas.some((g) => g.valor == null);
      const linhas: LinhaDado[] = [
        ...vencidas.slice(0, 3).map((g) => ({ rotulo: g.titulo ?? "Guia", valor: g.valor != null ? moeda(Number(g.valor)) : "valor não informado", detalhe: `venceu em ${formatarData(g.vencimento)}`, tom: "perigo" as const })),
        ...aVencer.slice(0, 5).map((g) => ({ rotulo: g.titulo ?? "Guia", valor: g.valor != null ? moeda(Number(g.valor)) : "valor não informado", detalhe: `vence em ${formatarData(g.vencimento)}`, tom: g.vencimento! <= somarDias(hoje, 3) ? ("alerta" as const) : undefined })),
      ];
      const partes = [
        aVencer.length ? `${aVencer.length} guia(s) a vencer, ${moeda(soma(aVencer))}` : "nenhuma guia a vencer",
        vencidas.length ? `${vencidas.length} vencida(s) sem pagamento informado, ${moeda(soma(vencidas))}` : null,
      ].filter(Boolean);
      return {
        assunto: "impostos",
        titulo,
        resumo: abertas.length ? `Você tem ${partes.join(" e ")}.` : "Não há guias em aberto publicadas pelo escritório.",
        linhas,
        periodo: `Guias com vencimento a partir de ${formatarData(somarDias(hoje, -180))}`,
        fonte: "Guias publicadas pelo escritório no portal e pagamentos informados por você.",
        limitacoes: [
          "Só aparecem as guias que o escritório já publicou; as do mês que ainda não saíram não entram.",
          ...(semValor ? ["Algumas guias não têm o valor informado no portal."] : []),
          ...(vencidas.length ? ["Guia vencida precisa ser recalculada: peça a atualização ao escritório."] : []),
        ],
        atalhos: atalhos([
          [vencidas.length ? "Ver guias vencidas" : "Central de impostos", `${base}/agenda${vencidas.length ? "?situacao=vencidas" : ""}`],
          ["Calendário", `${base}/calendario`],
        ]),
        disponivel: true,
      };
    }

    case "a_receber":
    case "a_pagar": {
      const receber = p.intencao === "a_receber";
      const titulo = receber ? "Contas a receber" : "Contas a pagar";
      if (!verFin) return semFin(p.intencao, titulo);
      const { data, error } = await ctx.supabase.rpc("financeiro_painel", { p_empresa_id: empresaId });
      if (error || !data) return indisponivel(p.intencao, titulo, "Não consegui ler o financeiro agora. Tente de novo em instantes.", "Financeiro do portal");
      const t = ((data as { titulos?: Record<string, Titulos> }).titulos ?? {})[receber ? "receber" : "pagar"];
      const v = (k: keyof Titulos) => ({ total: Number(t?.[k]?.total ?? 0), qtd: Number(t?.[k]?.qtd ?? 0) });
      const total = v("total");
      const vencido = v("vencido");
      const linhas: LinhaDado[] = [
        { rotulo: "Total em aberto", valor: moeda(total.total), detalhe: `${total.qtd} conta(s)` },
        { rotulo: receber ? "Atrasado (já venceu)" : "Vencido", valor: moeda(vencido.total), detalhe: `${vencido.qtd} conta(s)`, tom: vencido.qtd ? "perigo" : undefined },
        { rotulo: "Vence hoje", valor: moeda(v("hoje").total), detalhe: `${v("hoje").qtd} conta(s)`, tom: v("hoje").qtd ? "alerta" : undefined },
        { rotulo: "Próximos 7 dias", valor: moeda(v("d7").total), detalhe: `${v("d7").qtd} conta(s)` },
        { rotulo: "Próximos 30 dias", valor: moeda(v("d30").total), detalhe: `${v("d30").qtd} conta(s)` },
      ];
      return {
        assunto: p.intencao,
        titulo,
        resumo: total.qtd
          ? `Você tem ${moeda(total.total)} ${receber ? "a receber" : "a pagar"}${vencido.qtd ? `, sendo ${moeda(vencido.total)} ${receber ? "em atraso" : "já vencido"}` : ""}.`
          : `Não há contas ${receber ? "a receber" : "a pagar"} em aberto no financeiro.`,
        linhas,
        periodo: `Situação de hoje, ${formatarData(hoje)}`,
        fonte: `Contas ${receber ? "a receber" : "a pagar"} confirmadas no financeiro do portal.`,
        limitacoes: [
          receber ? "Vendas a prazo que não foram lançadas no financeiro não aparecem." : "Contas que não foram lançadas no financeiro não aparecem.",
          ...(receber ? [] : ["Compras no cartão de crédito entram pela fatura, não uma a uma."]),
        ],
        atalhos: atalhos([[titulo, `${f}/${receber ? "receber" : "pagar"}`], ["Fluxo de caixa", `${f}/fluxo`]]),
        disponivel: true,
      };
    }

    case "lucro":
    case "despesas": {
      const lucro = p.intencao === "lucro";
      const titulo = lucro ? `Resultado de ${fx.nome}` : `Gastos de ${fx.nome}`;
      if (!verFin) return semFin(p.intencao, titulo);
      const anteriorIni = somarMeses(competenciaAtual(), -1);
      const [d, ant] = await Promise.all([
        periodo(ctx, empresaId, fx.inicio, fx.fim),
        lucro && p.periodo === "mes" ? periodo(ctx, empresaId, anteriorIni, ultimoDiaDoMes(anteriorIni)) : Promise.resolve(null),
      ]);
      if (!d) return indisponivel(p.intencao, titulo, "Não consegui ler o financeiro agora. Tente de novo em instantes.", "Financeiro do portal");
      const resultado = d.receitas - d.despesas;
      if (lucro) {
        const linhas: LinhaDado[] = [
          { rotulo: "Receitas", valor: moeda(d.receitas) },
          { rotulo: "Despesas", valor: moeda(d.despesas) },
          { rotulo: resultado >= 0 ? "Lucro" : "Prejuízo", valor: moeda(Math.abs(resultado)), tom: resultado >= 0 ? "sucesso" : "perigo" },
        ];
        if (ant && (ant.receitas || ant.despesas)) {
          const r2 = ant.receitas - ant.despesas;
          linhas.push({ rotulo: `${r2 >= 0 ? "Lucro" : "Prejuízo"} de ${formatarCompetencia(anteriorIni, true)}`, valor: moeda(Math.abs(r2)), detalhe: "mês inteiro, para comparar" });
        }
        return {
          assunto: "lucro",
          titulo,
          resumo: !d.qtd_lancamentos
            ? `Não há receitas nem despesas lançadas em ${fx.nome}.`
            : resultado >= 0
              ? `Pelo que está lançado, a empresa teve lucro de ${moeda(resultado)} em ${fx.nome}.`
              : `Pelo que está lançado, a empresa teve prejuízo de ${moeda(-resultado)} em ${fx.nome}.`,
          linhas,
          periodo: fx.rotulo,
          fonte: "Receitas e despesas confirmadas no financeiro, pela data de competência.",
          limitacoes: [
            "É o resultado gerencial do portal, não o balanço contábil feito pelo escritório.",
            "Retiradas dos sócios, empréstimos e investimentos ficam fora do resultado.",
            "Despesas ainda não lançadas não entram.",
            ...(mesAberto ? ["O período ainda não terminou."] : []),
          ],
          atalhos: atalhos([
            ["DRE (resultado)", `${f}/relatorios/dre`],
            ["Financeiro", f],
          ]),
          disponivel: true,
        };
      }
      return {
        assunto: "despesas",
        titulo,
        resumo: d.despesas || d.saidas ? `Em ${fx.nome}, as despesas lançadas somam ${moeda(d.despesas)} e foram pagos ${moeda(d.saidas)}.` : `Não há despesas lançadas nem pagamentos em ${fx.nome}.`,
        linhas: [
          { rotulo: "Despesas lançadas (competência)", valor: moeda(d.despesas) },
          { rotulo: "Pago em caixa e bancos", valor: moeda(d.saidas) },
        ],
        periodo: fx.rotulo,
        fonte: "Despesas confirmadas no financeiro e pagamentos registrados.",
        limitacoes: ["Despesas ainda não lançadas não entram.", ...(mesAberto ? ["O período ainda não terminou."] : [])],
        atalhos: atalhos([
          ["Contas a pagar", `${f}/pagar`],
          ["DRE (resultado)", `${f}/relatorios/dre`],
        ]),
        disponivel: true,
      };
    }

    case "folha": {
      const titulo = `Gastos com pessoal em ${fx.nome}`;
      if (!verFin) return semFin("folha", titulo);
      const { data, error } = await ctx.supabase.rpc("assistente_despesas_por_categoria", { p_empresa_id: empresaId, p_inicio: fx.inicio, p_fim: fx.fim, p_prefixos: ["4.01", "4.02", "4.03"] });
      if (error) return indisponivel("folha", titulo, "Não consegui ler o financeiro agora. Tente de novo em instantes.", "Financeiro do portal");
      const linhas: LinhaDado[] = (data ?? []).map((c) => ({ rotulo: c.nome, valor: moeda(Number(c.total)), detalhe: `${c.quantidade} lançamento(s)` }));
      const total = (data ?? []).reduce((s, c) => s + Number(c.total), 0);
      if (linhas.length > 1) linhas.push({ rotulo: "Total", valor: moeda(total) });
      return {
        assunto: "folha",
        titulo,
        resumo: total ? `Os gastos com pessoal lançados em ${fx.nome} somam ${moeda(total)}.` : `Não há gastos com pessoal lançados no financeiro em ${fx.nome}.`,
        linhas,
        periodo: fx.rotulo,
        fonte: "Despesas lançadas no financeiro nas categorias Salários e encargos, Pró-labore e Benefícios.",
        limitacoes: [
          "A folha calculada pelo escritório ainda não vem para o portal: conta só o que foi lançado no financeiro.",
          "Lançamentos feitos em outras categorias não entram.",
          ...(mesAberto ? ["O período ainda não terminou."] : []),
        ],
        atalhos: atalhos([
          ["Contas a pagar", `${f}/pagar`],
          ["Funcionários", `${base}/rh/funcionarios`],
        ]),
        disponivel: true,
      };
    }

    case "saldo": {
      const titulo = "Saldo em caixa e bancos";
      if (!verFin) return semFin("saldo", titulo);
      const { data, error } = await ctx.supabase.rpc("financeiro_painel", { p_empresa_id: empresaId });
      if (error || !data) return indisponivel("saldo", titulo, "Não consegui ler o financeiro agora. Tente de novo em instantes.", "Financeiro do portal");
      const d = data as { saldo_disponivel?: number; contas?: { nome: string; saldo: number; disponivel: boolean; extrato_data: string | null }[] };
      const contas = d.contas ?? [];
      if (!contas.length) return indisponivel("saldo", titulo, "Nenhuma conta bancária ou caixa está cadastrado no financeiro.", "Financeiro do portal", atalhos([["Cadastrar contas", `${f}/caixa`]]));
      return {
        assunto: "saldo",
        titulo,
        resumo: `O saldo disponível hoje é de ${moeda(Number(d.saldo_disponivel ?? 0))}.`,
        linhas: contas.slice(0, 6).map((c) => ({ rotulo: c.nome, valor: moeda(Number(c.saldo)), detalhe: c.disponivel ? (c.extrato_data ? `extrato até ${formatarData(c.extrato_data)}` : undefined) : "não entra no saldo disponível" })),
        periodo: `Hoje, ${formatarData(hoje)}`,
        fonte: "Contas e caixas do financeiro, pelos lançamentos e extratos registrados.",
        limitacoes: ["O saldo só é exato com os lançamentos e a conciliação em dia."],
        atalhos: atalhos([
          ["Caixa e bancos", `${f}/caixa`],
          ["Conciliação", `${base}/conciliacao`],
        ]),
        disponivel: true,
      };
    }

    case "documentos": {
      const titulo = "Documentos que faltam";
      if (!verDocs) return indisponivel("documentos", titulo, "Seu acesso não inclui os documentos desta empresa.", "Pendências do mês");
      const { data } = await ctx.supabase
        .from("checklist_itens")
        .select("titulo, prazo, status, competencia")
        .eq("empresa_id", empresaId)
        .in("status", ["pendente", "correcao"])
        .order("prazo")
        .limit(50);
      const itens = data ?? [];
      const atrasados = itens.filter((i) => i.prazo && i.prazo < hoje);
      return {
        assunto: "documentos",
        titulo,
        resumo: itens.length
          ? `Faltam ${itens.length} documento(s)${atrasados.length ? `, ${atrasados.length} com o prazo vencido` : ""}.`
          : "Nenhum documento pendente agora. Tudo o que o escritório pediu foi entregue.",
        linhas: itens.slice(0, 6).map((i) => ({
          rotulo: i.titulo,
          valor: i.status === "correcao" ? "correção pedida" : "a enviar",
          detalhe: `${formatarCompetencia(i.competencia)}${i.prazo ? ` · prazo ${formatarData(i.prazo)}` : ""}`,
          tom: i.prazo && i.prazo < hoje ? "perigo" : i.status === "correcao" ? "alerta" : undefined,
        })),
        periodo: "Pendências em aberto de todos os meses",
        fonte: "Pendências do mês pedidas pelo escritório (checklist).",
        limitacoes: ["Só aparecem os documentos que o escritório pediu no checklist.", ...(itens.length > 6 ? [`Mostrando 6 de ${itens.length}.`] : [])],
        atalhos: atalhos([
          ["Pendências", `${base}/pendencias`],
          ["Enviar documentos", `${base}/enviar`],
        ]),
        disponivel: true,
      };
    }

    case "limite_simples": {
      const titulo = "Limite do Simples Nacional";
      if (ctx.acesso.regime_tributario !== "simples_nacional") return indisponivel("limite_simples", titulo, "A empresa não está no Simples Nacional, então o limite não se aplica.", "Cadastro da empresa no escritório");
      if (!ctx.pode("calculos.ver")) return indisponivel("limite_simples", titulo, "Seu acesso não inclui os cálculos de impostos desta empresa.", "Previsão de impostos");
      const comp = somarMeses(competenciaAtual(), -1);
      const { data, error } = await ctx.supabase.rpc("dados_previsao_impostos", { p_empresa_id: empresaId, p_competencia: comp });
      if (error || !data) return indisponivel("limite_simples", titulo, "Não consegui ler o faturamento agora. Tente de novo em instantes.", "Previsão de impostos");
      const l = calcularLimiteSimples(data as unknown as DadosPrevisao, comp);
      const teto = Number(SIMPLES.limite);
      const sub = Number(SIMPLES.sublimite);
      if (l.acumulado <= 0 && l.rbt12 <= 0) return indisponivel("limite_simples", titulo, "Sem dados suficientes: falta o faturamento do ano para acompanhar o limite.", "Notas fiscais e receitas informadas", atalhos([["Minha empresa", `${base}/minha-empresa`]]));
      const falta = Math.max(0, teto - l.acumulado);
      return {
        assunto: "limite_simples",
        titulo,
        resumo: `Faltam ${moeda(falta)} para o limite de ${moeda(teto)} no ano (${Math.round((l.acumulado / teto) * 1000) / 10}% usado).`,
        linhas: [
          { rotulo: `Faturamento de ${comp.slice(0, 4)} até ${formatarCompetencia(comp)}`, valor: moeda(l.acumulado) },
          { rotulo: "Últimos 12 meses (RBT12)", valor: moeda(l.rbt12) },
          { rotulo: "Projeção do ano no ritmo atual", valor: moeda(l.projecao), tom: l.projecao > teto ? "perigo" : l.projecao > sub ? "alerta" : undefined },
          { rotulo: "Falta para o sublimite", valor: moeda(Math.max(0, sub - l.acumulado)), detalhe: `sublimite de ${moeda(sub)} (ICMS e ISS saem do DAS)` },
        ],
        periodo: `Janeiro a ${formatarCompetencia(comp, true)}`,
        fonte: "Notas fiscais emitidas e receitas informadas ao escritório (a mesma base da previsão de impostos).",
        limitacoes: ["É uma estimativa: o enquadramento oficial é conferido pelo escritório.", `Considera os meses fechados até ${formatarCompetencia(comp)}.`],
        atalhos: atalhos([
          ["Minha empresa", `${base}/minha-empresa`],
          ["Cálculos de impostos", `${base}/calculos`],
        ]),
        disponivel: true,
      };
    }

    case "comparacao": {
      const mes = competenciaAtual();
      const ant = somarMeses(mes, -1);
      const dia = Number(hoje.slice(8, 10));
      const fimAnt = [ultimoDiaDoMes(ant), `${ant.slice(0, 8)}${String(dia).padStart(2, "0")}`].sort()[0];
      const titulo = `${formatarCompetencia(mes, true)} × ${formatarCompetencia(ant, true)}`;
      if (!verFin && !verNotas) return indisponivel("comparacao", titulo, "Seu acesso não inclui o financeiro nem as notas fiscais desta empresa.", "Financeiro e notas fiscais");
      const [a, b] = await Promise.all([periodo(ctx, empresaId, mes, hoje), periodo(ctx, empresaId, ant, fimAnt)]);
      if (!a || !b) return indisponivel("comparacao", titulo, "Não consegui ler os números agora. Tente de novo em instantes.", "Financeiro e notas fiscais");
      const linha = (rotulo: string, x: number, y: number, bom: "subir" | "descer"): LinhaDado => {
        const v = variacao(x, y);
        return { rotulo, valor: moeda(x), detalhe: `antes: ${moeda(y)}${v == null ? "" : ` · ${pct(v)?.replace(" sobre o período anterior", "")}`}`, tom: v == null || v === 0 ? undefined : (v > 0) === (bom === "subir") ? "sucesso" : "alerta" };
      };
      const linhas: LinhaDado[] = [];
      if (verNotas) linhas.push(linha("Notas fiscais de saída", a.notas_saida, b.notas_saida, "subir"));
      if (verFin) {
        linhas.push(linha("Recebido", a.entradas, b.entradas, "subir"));
        linhas.push(linha("Pago", a.saidas, b.saidas, "descer"));
        linhas.push(linha("Resultado (receitas − despesas)", a.receitas - a.despesas, b.receitas - b.despesas, "subir"));
      }
      const ref = verNotas && (a.notas_saida || b.notas_saida) ? { n: "faturou em notas", x: a.notas_saida, y: b.notas_saida } : { n: "recebeu", x: a.entradas, y: b.entradas };
      const v = variacao(ref.x, ref.y);
      return {
        assunto: "comparacao",
        titulo,
        resumo:
          v == null
            ? `Até o dia ${dia}, você ${ref.n} ${moeda(ref.x)}; no mesmo período de ${formatarCompetencia(ant, true)} não houve movimento para comparar.`
            : `Até o dia ${dia}, você ${ref.n} ${moeda(ref.x)}, ${Math.abs(v)}% ${v >= 0 ? "a mais" : "a menos"} que no mesmo período de ${formatarCompetencia(ant, true)}.`,
        linhas,
        periodo: `${formatarData(mes)} a ${formatarData(hoje)} comparado com ${formatarData(ant)} a ${formatarData(fimAnt)}`,
        fonte: "Notas fiscais de saída e financeiro do portal.",
        limitacoes: ["Compara os mesmos dias dos dois meses, para ser justo com o mês em andamento.", "Lançamentos feitos depois podem mudar os números."],
        atalhos: atalhos([
          ["Início (painel)", base],
          ["Financeiro", f],
        ]),
        disponivel: true,
      };
    }
  }
}

export const ROTULO_ASSUNTO: Record<Intencao, string> = {
  faturamento: "Dados: faturamento",
  impostos: "Dados: impostos",
  a_receber: "Dados: a receber",
  a_pagar: "Dados: a pagar",
  lucro: "Dados: lucro",
  despesas: "Dados: gastos",
  folha: "Dados: pessoal",
  saldo: "Dados: saldo",
  documentos: "Dados: documentos",
  limite_simples: "Dados: limite do Simples",
  comparacao: "Dados: comparação",
};
