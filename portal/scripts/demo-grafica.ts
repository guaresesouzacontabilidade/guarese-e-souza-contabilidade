/**
 * Acabamento gráfico de DEMONSTRAÇÃO (dados FICTÍCIOS): a Acabamento Gráfico
 * Exemplo, em Palmas (CNAE 1822-9/99 — acabamentos gráficos, exceto
 * encadernação e plastificação), que faz refile, corte e vinco, dobra, hot
 * stamping, verniz UV localizado, relevo, serrilha e montagem de caixas para
 * gráficas, agências e comércios:
 *  - o dono gerencia; a produção (usuária do portal) abre e move as OS e
 *    recebe no caixa;
 *  - serviços com o tempo de acerto da máquina e o tempo por milheiro, as
 *    máquinas de cada setor (guilhotina, corte e vinco, dobradeira, hot
 *    stamping, verniz UV, mesa de colagem) e a equipe;
 *  - as últimas 3 semanas de OS entregues, gravadas direto, com o hot
 *    stamping levando mais que o estimado — acerto e milheiro mais lentos (o
 *    relatório sugere ajustar);
 *  - a produção de hoje pelas funções do portal: na fila (uma urgente), em
 *    execução (uma pausada esperando o cliente aprovar a prova) e prontas,
 *    com sinal e pagamentos pelo caixa;
 *  - a loja ligada: insumos em estoque (papel cartão, foil, cola, caixas — o
 *    foil abaixo do mínimo), clientes e um orçamento de caixas para doces.
 * Só cria na primeira vez (o seed pode rodar de novo).
 */
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sessao } from "./demo-documentos";

function cnpjValido(base12: string) {
  const calc = (b: string, pesos: number[]) => {
    const s = b.split("").reduce((acc, c, i) => acc + Number(c) * pesos[i], 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = calc(base12, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${base12}${d1}${calc(base12 + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])}`;
}

function ok<T>(nome: string, r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(`Acabamento gráfico de demonstração (${nome}): ${r.error.message}`);
  return r.data;
}

const codigo = () =>
  Array.from(randomBytes(12))
    .map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36])
    .join("");
function hoje() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Araguaina" }).format(new Date());
}
function somarDias(data: string, dias: number) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
const momento = (data: string, hora: string) => new Date(`${data}T${hora}:00-03:00`);
const mais = (d: Date, minutos: number) => new Date(d.getTime() + minutos * 60_000);
const arred = (v: number) => Math.round(v * 100) / 100;

const CLIENTES = [
  "Gráfica Impressão Rápida (fictícia)",
  "Agência Criativa Palmas (fictícia)",
  "Doce Sabor Confeitaria (fictícia)",
  "Restaurante Sabor do Cerrado (fictício)",
  "Colégio Saber Exemplo (fictício)",
  "Ana e Bruno — convites de casamento (fictícios)",
  "Editora Rio Tocantins (fictícia)",
  "Farmácia Bem Estar (fictícia)",
];

/** Serviços de acabamento: unidade, minutos por unidade, minutos de acerto da máquina, preço por unidade e setor (máquina). */
const SERVICOS = {
  refile: { nome: "Refile na guilhotina", unidade: "milheiro", minutos_por_unidade: 6, minutos_fixos: 10, valor_unitario: 18, setor: "Guilhotina" },
  corte: { nome: "Corte e vinco", unidade: "milheiro", minutos_por_unidade: 25, minutos_fixos: 40, valor_unitario: 95, setor: "Corte e vinco" },
  dobra: { nome: "Dobra", unidade: "milheiro", minutos_por_unidade: 12, minutos_fixos: 15, valor_unitario: 35, setor: "Dobradeira" },
  hot: { nome: "Hot stamping", unidade: "milheiro", minutos_por_unidade: 40, minutos_fixos: 30, valor_unitario: 160, setor: "Hot stamping" },
  verniz: { nome: "Verniz UV localizado", unidade: "milheiro", minutos_por_unidade: 20, minutos_fixos: 25, valor_unitario: 120, setor: "Verniz UV" },
  relevo: { nome: "Relevo seco", unidade: "milheiro", minutos_por_unidade: 35, minutos_fixos: 30, valor_unitario: 140, setor: "Hot stamping" },
  serrilha: { nome: "Serrilha e picote", unidade: "milheiro", minutos_por_unidade: 15, minutos_fixos: 20, valor_unitario: 45, setor: "Corte e vinco" },
  colagem: { nome: "Montagem e colagem de caixas", unidade: "cento", minutos_por_unidade: 30, minutos_fixos: 10, valor_unitario: 38, setor: "Mesa de colagem" },
  embalagem: { nome: "Contagem e embalagem", unidade: "milheiro", minutos_por_unidade: 8, minutos_fixos: 5, valor_unitario: 12, setor: "Expedição" },
} as const;
type Chave = keyof typeof SERVICOS;

/** Insumos da loja (estoque): papel, foil, cola, verniz e caixas de entrega. */
const INSUMOS = [
  { chave: "triplex", descricao: "Papel cartão triplex 300 g/m² 66 × 96 cm", grupo: "Papéis", ncm: "48109290", unidade: "FL", preco: "4.20", custo: "2.60", minimo: "500", estoque: "1800" },
  { chave: "foil", descricao: "Foil para hot stamping dourado 64 cm × 120 m", grupo: "Hot stamping", ncm: "32121000", unidade: "RL", preco: "210.00", custo: "135.00", minimo: "4", estoque: "2" },
  { chave: "foil_prata", descricao: "Foil para hot stamping prata 64 cm × 120 m", grupo: "Hot stamping", ncm: "32121000", unidade: "RL", preco: "210.00", custo: "135.00", minimo: "2", estoque: "5" },
  { chave: "verniz", descricao: "Verniz UV brilho (galão 5 L)", grupo: "Verniz", ncm: "32089090", unidade: "GL", preco: "380.00", custo: "245.00", minimo: "2", estoque: "4" },
  { chave: "cola", descricao: "Cola PVA para caixas (balde 4 kg)", grupo: "Colagem", ncm: "35069190", unidade: "BD", preco: "62.00", custo: "38.00", minimo: "3", estoque: "6" },
  { chave: "fita", descricao: "Fita dupla face 12 mm × 30 m", grupo: "Colagem", ncm: "39191000", unidade: "RL", preco: "9.90", custo: "5.20", minimo: "20", estoque: "48" },
  { chave: "caixa", descricao: "Caixa de papelão para entrega 40 × 30 × 20 cm", grupo: "Expedição", ncm: "48191000", unidade: "UN", preco: "6.50", custo: "3.80", minimo: "50", estoque: "160" },
] as const;

export async function semearGrafica(
  admin: SupabaseClient,
  comoAdmin: SupabaseClient,
  conexao: { url: string; publica: string },
  opcoes: {
    dominio: string;
    contadorId: string;
    inicioAtendimento: string;
    garantirUsuario: (email: string, nome: string) => Promise<string>;
    permissoesTitular: string[];
  },
): Promise<boolean> {
  const documento = cnpjValido("889900000004");
  // Os usuários primeiro: numa nova rodada do seed eles recebem a senha informada
  const idDono = await opcoes.garantirUsuario(`grafica@${opcoes.dominio}`, "Sr. Ricardo — Acabamento Gráfico (Demonstração)");
  const idProducao = await opcoes.garantirUsuario(`producao.grafica@${opcoes.dominio}`, "Produção — Acabamento Gráfico (Demonstração)");
  const { data: existente } = await admin.from("empresas").select("id").eq("documento", documento).maybeSingle();
  if (existente) {
    const { count } = await admin.from("os_ordens").select("id", { count: "exact", head: true }).eq("empresa_id", existente.id);
    if (count) return false;
  }
  const empresaId =
    (existente?.id as string | undefined) ??
    (ok(
      "empresa",
      await comoAdmin.rpc("criar_empresa", {
        p_dados: {
          razao_social: "ACABAMENTOS GRAFICOS EXEMPLO LTDA (DEMONSTRAÇÃO)",
          nome_fantasia: "Acabamento Gráfico Exemplo (DEMO)",
          tipo_pessoa: "PJ",
          documento,
          regime_tributario: "simples_nacional",
          atividade_principal: "Serviços de acabamentos gráficos, exceto encadernação e plastificação",
          cnae: "1822-9/99",
          servicos: ["contabil", "fiscal", "folha", "financeiro"],
          logradouro: "Quadra 1103 Sul, Alameda 10 (fictícia)",
          numero: "18",
          bairro: "Plano Diretor Sul",
          cidade: "Palmas",
          uf: "TO",
          cep: "77024140",
          telefone: "63999996666",
          email: `grafica@${opcoes.dominio}`,
          contador_responsavel_id: opcoes.contadorId,
          data_inicio_atendimento: opcoes.inicioAtendimento,
          demonstracao: true,
        },
      }),
    ) as string);

  ok(
    "acesso do dono",
    await admin
      .from("empresa_membros")
      .upsert(
        { empresa_id: empresaId, user_id: idDono, papel: "cliente_titular", permissoes: [...new Set([...opcoes.permissoesTitular, "os.operar", "os.gerenciar"])], ativo: true },
        { onConflict: "empresa_id,user_id" },
      ),
  );
  ok(
    "acesso da produção",
    await admin
      .from("empresa_membros")
      .upsert(
        { empresa_id: empresaId, user_id: idProducao, papel: "cliente_colaborador", permissoes: ["empresa.ver", "gestao.vender", "os.operar", "mensagens.usar"], ativo: true },
        { onConflict: "empresa_id,user_id" },
      ),
  );
  // O escritório liga as ordens de serviço (vêm desligadas) e deixa o CT-e de fora
  await admin.from("empresas").update({ ferramentas_desligadas: ["cte"], contribuinte_iss: true, tem_empregados: true }).eq("id", empresaId);
  // E liga a gestão da loja (caixa, estoque de insumos, orçamentos e as contas do Financeiro)
  ok(
    "ligar a loja",
    await comoAdmin.rpc("gestao_configurar", {
      p_empresa_id: empresaId,
      p_dados: {
        ativa: true,
        perfil_fiscal: "servicos",
        permitir_venda_prazo: true,
        validade_orcamento_dias: 10,
        mensagem_comprovante: "Acabamento Gráfico Exemplo — refile, corte e vinco, hot stamping e verniz UV.\nSeg a sex 7h30 às 17h30. (DEMONSTRAÇÃO)",
      },
    }),
  );

  const dono = await sessao(admin, conexao.url, conexao.publica, `grafica@${opcoes.dominio}`);
  const producao = await sessao(admin, conexao.url, conexao.publica, `producao.grafica@${opcoes.dominio}`);
  try {
    ok(
      "configuração das OS",
      await dono.rpc("os_configurar", {
        p_empresa_id: empresaId,
        p_dados: {
          nome_exibicao: "Acabamento Gráfico Exemplo",
          telefone: "63999996666",
          hora_inicio: "07:30",
          hora_fim: "17:30",
          dias_semana: [1, 2, 3, 4, 5],
          executores_simultaneos: 3,
          mensagem_pronta: "Olá, {cliente}! Aqui é da {loja}. Seu trabalho (OS nº {numero}) está pronto para retirada. Acompanhe: {link}",
          rodape_impressao: "Confira a quantidade e o acabamento na retirada. Trabalhos prontos ficam guardados por até 10 dias.",
        },
      }),
    );
    const ids = {} as Record<Chave, string>;
    for (const [chave, s] of Object.entries(SERVICOS) as [Chave, (typeof SERVICOS)[Chave]][]) {
      ids[chave] = ok(
        `serviço ${s.nome}`,
        await dono.rpc("os_servico_salvar", {
          p_empresa_id: empresaId,
          p_id: null,
          p_dados: { nome: s.nome, unidade: s.unidade, minutos_por_unidade: String(s.minutos_por_unidade), minutos_fixos: String(s.minutos_fixos), valor_unitario: s.valor_unitario.toFixed(2), setor: s.setor },
        }),
      ) as string;
    }
    // Máquinas de cada setor (a previsão espera a fila de cada uma)
    const { data: setores } = await admin.from("os_setores").select("id, nome").eq("empresa_id", empresaId);
    for (const [nome, maquinas] of [["Guilhotina", 1], ["Corte e vinco", 1], ["Dobradeira", 1], ["Hot stamping", 1], ["Verniz UV", 1], ["Mesa de colagem", 2], ["Expedição", 1]] as const) {
      const st = (setores ?? []).find((x) => x.nome === nome);
      if (st) ok(`setor ${nome}`, await dono.rpc("os_setor_salvar", { p_empresa_id: empresaId, p_id: st.id, p_dados: { nome, maquinas: String(maquinas) } }));
    }
    const pessoa = async (nome: string, cor: string) => ok(`equipe ${nome}`, await dono.rpc("os_equipe_salvar", { p_empresa_id: empresaId, p_id: null, p_dados: { nome, cor } })) as string;
    const roberto = await pessoa("Roberto (guilhotina e corte e vinco)", "#2563eb");
    const sandra = await pessoa("Sandra (hot stamping e relevo)", "#d97706");
    const edson = await pessoa("Edson (verniz e dobra)", "#16a34a");
    const luana = await pessoa("Luana (colagem e expedição)", "#db2777");

    // Histórico: OS entregues nas últimas 3 semanas (o hot stamping leva ~45 min de acerto e ~65 por milheiro, não 30 e 40)
    const h = hoje();
    const COMBOS: [Chave, number][][] = [
      [["refile", 2], ["embalagem", 2]],
      [["corte", 0.5], ["colagem", 5]],
      [["hot", 0.5], ["refile", 0.5]],
      [["verniz", 1], ["corte", 1]],
      [["dobra", 5], ["embalagem", 5]],
      [["serrilha", 3], ["refile", 3]],
      [["relevo", 0.5], ["hot", 0.5], ["refile", 0.5]],
    ];
    const ordens: Record<string, unknown>[] = [];
    const itens: Record<string, unknown>[] = [];
    const eventos: Record<string, unknown>[] = [];
    let numero = 0;
    for (let dia = 21; dia >= 1; dia--) {
      const data = somarDias(h, -dia);
      const semana = new Date(`${data}T12:00:00Z`).getUTCDay();
      if (semana === 0 || semana === 6) continue;
      for (let k = 0; k < 2; k++) {
        numero++;
        const id = crypto.randomUUID();
        const fator = 1 + ((numero * 3) % 4) * 0.5;
        const lista = COMBOS[numero % COMBOS.length].map(([chave, qtd]) => {
          const s = SERVICOS[chave];
          const quantidade = arred(qtd * fator);
          return { servico_id: ids[chave], descricao: s.nome, quantidade, unidade: s.unidade, minutos_estimados: arred(s.minutos_fixos + s.minutos_por_unidade * quantidade), valor_unitario: s.valor_unitario, chave };
        });
        const estimado = arred(lista.reduce((s, i) => s + i.minutos_estimados, 0));
        const real = arred(
          lista.reduce((s, i) => s + (i.chave === "hot" ? 45 + 65 * i.quantidade : i.minutos_estimados * (0.9 + (numero % 3) * 0.1)), 0),
        );
        const pausa = numero % 6 === 0 ? 40 : 0;
        const aberta = momento(data, k === 0 ? "08:00" : "13:30");
        const iniciada = mais(aberta, 30 + (numero % 4) * 20);
        const pronta = mais(iniciada, real + pausa);
        const prazo = mais(aberta, estimado + 120 + (numero % 2) * 240);
        const entregue = mais(pronta, 90 + (numero % 5) * 60);
        const valor = arred(lista.reduce((s, i) => s + i.quantidade * i.valor_unitario, 0));
        ordens.push({
          id,
          empresa_id: empresaId,
          numero,
          codigo_publico: codigo(),
          cliente_nome: CLIENTES[numero % CLIENTES.length],
          cliente_telefone: `6399980${String(1000 + numero).slice(-4)}`,
          prioridade: numero % 8 === 0 ? "urgente" : "normal",
          etapa: "entregue",
          responsavel_id: [roberto, sandra, edson, luana][numero % 4],
          ordem: numero,
          prazo: prazo.toISOString(),
          previsao: mais(aberta, estimado + 60).toISOString(),
          minutos_estimados: estimado,
          valor_total: valor,
          minutos_execucao: real,
          minutos_pausa: pausa,
          aberta_em: aberta.toISOString(),
          iniciada_em: iniciada.toISOString(),
          pronta_em: pronta.toISOString(),
          entregue_em: entregue.toISOString(),
          retirado_por: "Cliente (fictício)",
          // Pago, menos duas (o relatório mostra as entregues sem receber tudo)
          valor_recebido: numero % 13 === 5 ? 0 : valor,
          criado_por: idProducao,
        });
        lista.forEach((i, n) =>
          itens.push({
            servico_id: i.servico_id,
            descricao: i.descricao,
            quantidade: i.quantidade,
            unidade: i.unidade,
            minutos_estimados: i.minutos_estimados,
            valor_unitario: i.valor_unitario,
            empresa_id: empresaId,
            ordem_id: id,
            posicao: n + 1,
          }),
        );
        eventos.push(
          { empresa_id: empresaId, ordem_id: id, tipo: "criada", para_etapa: "fila", usuario: idProducao, em: aberta.toISOString() },
          { empresa_id: empresaId, ordem_id: id, tipo: "etapa", de_etapa: "fila", para_etapa: "execucao", usuario: idProducao, em: iniciada.toISOString() },
          ...(pausa
            ? [
                { empresa_id: empresaId, ordem_id: id, tipo: "pausa", detalhe: "Aguardando o cliente aprovar a prova", usuario: idProducao, em: mais(iniciada, 10).toISOString() },
                { empresa_id: empresaId, ordem_id: id, tipo: "retomada", detalhe: "Aguardando o cliente aprovar a prova", usuario: idProducao, em: mais(iniciada, 50).toISOString() },
              ]
            : []),
          { empresa_id: empresaId, ordem_id: id, tipo: "etapa", de_etapa: "execucao", para_etapa: "pronta", usuario: idProducao, em: pronta.toISOString() },
          { empresa_id: empresaId, ordem_id: id, tipo: "etapa", de_etapa: "pronta", para_etapa: "entregue", detalhe: "Retirado por Cliente (fictício)", usuario: idProducao, em: entregue.toISOString() },
        );
      }
    }
    ok("histórico", await admin.from("os_ordens").insert(ordens));
    ok("itens do histórico", await admin.from("os_itens").insert(itens));
    ok("eventos do histórico", await admin.from("os_eventos").insert(eventos));
    ok("numeração", await admin.from("os_config").update({ proximo_numero: numero + 1 }).eq("empresa_id", empresaId));

    // Insumos em estoque e clientes da loja
    const insumo: Record<string, string> = {};
    for (const p of INSUMOS) {
      insumo[p.chave] = ok(
        `insumo ${p.descricao}`,
        await dono.rpc("gestao_produto_salvar", {
          p_empresa_id: empresaId,
          p_id: null,
          p_dados: { descricao: p.descricao, grupo: p.grupo, ncm: p.ncm, unidade: p.unidade, valor_unitario: p.preco, preco_custo: p.custo, controla_estoque: true, estoque_minimo: p.minimo, ativo: true },
        }),
      ) as string;
      ok(
        `estoque ${p.descricao}`,
        await dono.rpc("gestao_estoque_lancar", {
          p_empresa_id: empresaId,
          p_dados: { tipo: "entrada_manual", produto_id: insumo[p.chave], quantidade: p.estoque, custo_unitario: p.custo, observacao: "Estoque inicial (DEMONSTRAÇÃO)" },
        }),
      );
    }
    // Os serviços também como itens da loja (sem estoque), para os orçamentos
    const itemServico = async (chave: Chave) =>
      ok(
        `item ${SERVICOS[chave].nome}`,
        await dono.rpc("gestao_produto_salvar", {
          p_empresa_id: empresaId,
          p_id: null,
          p_dados: {
            descricao: `${SERVICOS[chave].nome} (${SERVICOS[chave].unidade})`,
            grupo: "Serviços de acabamento",
            ncm: "00000000",
            unidade: SERVICOS[chave].unidade === "cento" ? "CENTO" : "MILH",
            valor_unitario: SERVICOS[chave].valor_unitario.toFixed(2),
            preco_custo: "0",
            controla_estoque: false,
            ativo: true,
          },
        }),
      ) as string;
    const orcCorte = await itemServico("corte");
    const orcColagem = await itemServico("colagem");
    const orcHot = await itemServico("hot");
    await itemServico("refile");
    await itemServico("verniz");
    const cliente = async (nome: string, doc: string, telefone: string) =>
      ok(`cliente ${nome}`, await dono.rpc("gestao_cliente_salvar", { p_empresa_id: empresaId, p_dados: { nome, documento: doc, telefone } })) as string;
    const doceSabor = await cliente("DOCE SABOR CONFEITARIA EXEMPLO LTDA (DEMO)", cnpjValido("889922000001"), "63988880001");
    await cliente("GRAFICA IMPRESSAO RAPIDA EXEMPLO LTDA (DEMO)", cnpjValido("889922000002"), "63988880002");
    await cliente("AGENCIA CRIATIVA PALMAS EXEMPLO LTDA (DEMO)", cnpjValido("889922000003"), "63988880003");
    ok(
      "orçamento",
      await dono.rpc("gestao_orcamento_salvar", {
        p_empresa_id: empresaId,
        p_id: null,
        p_dados: {
          cliente_id: doceSabor,
          itens: [
            { produto_id: orcCorte, quantidade: "3", preco_unitario: "95" },
            { produto_id: orcColagem, quantidade: "30", preco_unitario: "38" },
            { produto_id: orcHot, quantidade: "3", preco_unitario: "160" },
          ],
          observacao: "Caixas para doces com logo dourado em hot stamping: 3.000 unidades. Faca de corte e vinco por conta do cliente. Valores de DEMONSTRAÇÃO.",
        },
      }),
    );

    // Hoje, pelas funções do portal (a produção abre e move as OS)
    const abrir = async (dados: Record<string, unknown>) => ok("abrir OS", await producao.rpc("os_salvar", { p_empresa_id: empresaId, p_id: null, p_dados: dados })) as string;
    const item = (chave: Chave, quantidade: number) => ({ servico_id: ids[chave], quantidade });
    const a = await abrir({
      cliente_nome: CLIENTES[5],
      cliente_telefone: "63999981005",
      responsavel_id: sandra,
      itens: [item("hot", 0.3), item("relevo", 0.3), item("refile", 0.3)],
      descricao: "300 convites de casamento: nomes em hot stamping dourado e monograma em relevo seco. Papel do cliente.",
    });
    const b = await abrir({
      cliente_nome: CLIENTES[2],
      cliente_telefone: "63999981002",
      responsavel_id: roberto,
      itens: [item("corte", 1), item("colagem", 10)],
      descricao: "1.000 caixas para brigadeiro (faca nº 14). Montar e colar.",
    });
    const c = await abrir({ cliente_nome: CLIENTES[1], cliente_telefone: "63999981001", responsavel_id: edson, itens: [item("dobra", 5), item("embalagem", 5)], descricao: "5.000 folders em 2 dobras (sanfona)." });
    const d = await abrir({
      cliente_nome: CLIENTES[3],
      cliente_telefone: "63999981003",
      prioridade: "urgente",
      itens: [item("verniz", 1), item("refile", 1)],
      descricao: "1.000 cardápios com verniz UV localizado no logo. Inauguração amanhã.",
    });
    await abrir({ cliente_nome: CLIENTES[0], cliente_telefone: "63999981000", itens: [item("serrilha", 3), item("refile", 3)], descricao: "3.000 blocos de rifa com serrilha no canhoto." });
    await abrir({ cliente_nome: CLIENTES[4], itens: [item("refile", 4), item("embalagem", 4)] });
    const e = await abrir({ cliente_nome: CLIENTES[7], cliente_telefone: "63999981007", responsavel_id: sandra, itens: [item("hot", 1), item("refile", 1)], descricao: "1.000 cartões de visita com logo prata." });

    for (const id of [a, b, c, e]) ok("iniciar", await producao.rpc("os_mover", { p_id: id, p_etapa: "execucao" }));
    for (const id of [c, e]) ok("pronta", await producao.rpc("os_mover", { p_id: id, p_etapa: "pronta" }));
    ok("pausar", await producao.rpc("os_pausar", { p_id: b, p_motivo: "Aguardando o cliente aprovar a prova da caixa montada" }));
    const agora = new Date();
    await admin.from("os_ordens").update({ execucao_desde: mais(agora, -35).toISOString(), iniciada_em: mais(agora, -35).toISOString(), aberta_em: mais(agora, -100).toISOString() }).eq("id", a);
    await admin.from("os_ordens").update({ minutos_execucao: 45, pausada_em: mais(agora, -25).toISOString(), iniciada_em: mais(agora, -70).toISOString(), aberta_em: mais(agora, -140).toISOString() }).eq("id", b);
    await admin.from("os_ordens").update({ minutos_execucao: 92, iniciada_em: mais(agora, -150).toISOString(), pronta_em: mais(agora, -50).toISOString(), aberta_em: mais(agora, -240).toISOString() }).eq("id", c);
    await admin.from("os_ordens").update({ minutos_execucao: 74, iniciada_em: mais(agora, -110).toISOString(), pronta_em: mais(agora, -25).toISOString(), aberta_em: mais(agora, -200).toISOString() }).eq("id", e);

    // Sinal e pagamentos pelo caixa da produção
    ok("abrir o caixa", await producao.rpc("gestao_caixa_abrir", { p_empresa_id: empresaId, p_caixa_nome: "Balcão", p_valor_abertura: 100 }));
    const { data: valores } = await admin.from("os_ordens").select("id, valor_total").in("id", [a, c, d, e]);
    const total = (id: string) => Number(valores?.find((v) => v.id === id)?.valor_total ?? 0);
    const pagar = async (id: string, forma: string, valor: number, vencimento = "") => {
      if (valor <= 0) return;
      ok("recebimento da OS", await producao.rpc("os_pagamento_registrar", { p_ordem_id: id, p_dados: { forma, valor: valor.toFixed(2), vencimento } }));
    };
    await pagar(a, "pix", arred(total(a) / 2));
    await pagar(d, "dinheiro", 50);
    await pagar(c, "pix", total(c));
    await pagar(e, "a_receber", total(e), somarDias(h, 15));
  } finally {
    await dono.auth.signOut();
    await producao.auth.signOut();
  }
  return true;
}
