/**
 * Escritório de advocacia de DEMONSTRAÇÃO (dados FICTÍCIOS): a Martins & Prado
 * Advocacia, em Palmas, com a gestão na modalidade "advocacia":
 *  - a sócia (usuária do portal) vê todos os processos; o advogado associado
 *    (também usuário) vê só os processos em que é responsável ou está na
 *    equipe; uma estagiária está cadastrada sem usuário (sai nos documentos,
 *    não entra no portal);
 *  - clientes com a qualificação completa (pessoa física e jurídica, com o
 *    representante), processos com número CNJ válido (cível, trabalhista,
 *    execução, divórcio ainda não distribuído e um caso encerrado), partes
 *    contrárias e andamentos das últimas semanas;
 *  - um modelo próprio (procuração personalizada) e documentos feitos pelos
 *    modelos, preenchidos pelas mesmas regras do portal: alguns finais (o
 *    advogado completou o que faltava, em uma segunda versão) e rascunhos com
 *    pendências destacadas;
 *  - um papel timbrado fictício (desenhado aqui), para os PDFs e o Word saírem
 *    no papel do escritório.
 * Só cria na primeira vez (o seed pode rodar de novo; numa rodada nova, só
 * completa o papel timbrado se ainda não tiver).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { sessao } from "./demo-documentos";
import { modeloPronto } from "../src/lib/advocacia/modelos";
import { preencher, type AdvogadoDoc, type DadosPreenchimento, type EscritorioDoc, type PessoaDoc, type ProcessoDoc } from "../src/lib/advocacia/preencher";
import { pendencias } from "../src/lib/advocacia/formato";

function cnpjValido(base12: string) {
  const calc = (b: string, pesos: number[]) => {
    const s = b.split("").reduce((acc, c, i) => acc + Number(c) * pesos[i], 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = calc(base12, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${base12}${d1}${calc(base12 + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])}`;
}

function cpfValido(base9: string) {
  const calc = (b: string) => {
    const s = b.split("").reduce((acc, c, i) => acc + Number(c) * (b.length + 1 - i), 0);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = calc(base9);
  return `${base9}${d1}${calc(base9 + d1)}`;
}

/** Número CNJ com o dígito verificador certo (módulo 97): sequencial, ano, justiça, tribunal e origem. */
function cnj(sequencial: string, ano: string, justica: string, tribunal: string, origem: string) {
  const base = BigInt(`${sequencial}${ano}${justica}${tribunal}${origem}00`);
  const dv = String(98n - (base % 97n)).padStart(2, "0");
  return `${sequencial}${dv}${ano}${justica}${tribunal}${origem}`;
}

function ok<T>(nome: string, r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(`Escritório de advocacia de demonstração (${nome}): ${r.error.message}`);
  return r.data;
}

function hoje() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Araguaina" }).format(new Date());
}
function somarDias(data: string, dias: number) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Papel timbrado fictício (A4, 200 dpi): faixa no topo com o nome, filete dourado e rodapé com o endereço. */
async function desenharTimbre(): Promise<Buffer> {
  const { createCanvas } = await import("@napi-rs/canvas");
  const [l, a] = [1654, 2339];
  const c = createCanvas(l, a);
  const g = c.getContext("2d");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, l, a);
  g.fillStyle = "#1f3a5f";
  g.fillRect(0, 0, l, 230);
  g.fillStyle = "#c8a24a";
  g.fillRect(0, 230, l, 16);
  g.fillStyle = "#ffffff";
  g.font = "bold 66px serif";
  g.fillText("MARTINS & PRADO", 140, 128);
  g.font = "34px serif";
  g.fillText("A D V O C A C I A", 142, 184);
  g.textAlign = "right";
  g.font = "28px sans-serif";
  g.fillText("Quadra 104 Norte, Sala 302 — Palmas/TO", l - 140, 112);
  g.fillText("(63) 99999-5555 · DEMONSTRAÇÃO", l - 140, 156);
  g.fillStyle = "#eef2f7";
  g.fillRect(0, a - 150, l, 150);
  g.fillStyle = "#c8a24a";
  g.fillRect(0, a - 150, l, 10);
  g.fillStyle = "#1f3a5f";
  g.textAlign = "center";
  g.font = "26px sans-serif";
  g.fillText("Martins & Prado Advocacia (fictício) · OAB/TO nº 999 · papel timbrado de DEMONSTRAÇÃO", l / 2, a - 62);
  return c.encode("jpeg", 90);
}

/** O escritório fictício envia o papel timbrado (pelo armazenamento, com as regras de acesso da sócia). */
async function semearTimbre(socia: SupabaseClient, empresaId: string) {
  const caminho = `${empresaId}/timbre-demo.jpg`;
  ok("papel timbrado (arquivo)", await socia.storage.from("adv-timbres").upload(caminho, await desenharTimbre(), { contentType: "image/jpeg", upsert: true }));
  ok(
    "papel timbrado",
    await socia.rpc("adv_timbre_definir", {
      p_empresa_id: empresaId,
      p_dados: { timbre_path: caminho, timbre_origem: "imagem", margem_sup: "40", margem_inf: "28", margem_esq: "25", margem_dir: "20" },
    }),
  );
}

type Cliente = PessoaDoc & { id: string };
type Advogado = AdvogadoDoc & { id: string };
type Processo = ProcessoDoc & { id: string; responsavel: Advogado; equipe: Advogado[]; parte: PessoaDoc | null };

export async function semearAdvocacia(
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
  const documento = cnpjValido("889900000003");
  // Os usuários primeiro: numa nova rodada do seed eles recebem a senha informada
  const idHelena = await opcoes.garantirUsuario(`advocacia@${opcoes.dominio}`, "Dra. Helena — Martins & Prado (Demonstração)");
  const idLucas = await opcoes.garantirUsuario(`advogado2@${opcoes.dominio}`, "Dr. Lucas — Martins & Prado (Demonstração)");
  const { data: existente } = await admin.from("empresas").select("id").eq("documento", documento).maybeSingle();
  if (existente) {
    const { count } = await admin.from("adv_clientes").select("id", { count: "exact", head: true }).eq("empresa_id", existente.id);
    if (count) {
      // Escritório já criado: completa com o papel timbrado, se ainda não tiver
      const { data: cfg } = await admin.from("adv_config").select("timbre_path").eq("empresa_id", existente.id).maybeSingle();
      if (cfg?.timbre_path) return false;
      const socia = await sessao(admin, conexao.url, conexao.publica, `advocacia@${opcoes.dominio}`);
      try {
        await semearTimbre(socia, existente.id as string);
      } finally {
        await socia.auth.signOut();
      }
      return true;
    }
  }
  const empresaId =
    (existente?.id as string | undefined) ??
    (ok(
      "empresa",
      await comoAdmin.rpc("criar_empresa", {
        p_dados: {
          razao_social: "MARTINS E PRADO SOCIEDADE DE ADVOGADOS EXEMPLO (DEMONSTRAÇÃO)",
          nome_fantasia: "Martins & Prado Advocacia (DEMO)",
          tipo_pessoa: "PJ",
          documento,
          regime_tributario: "simples_nacional",
          atividade_principal: "Serviços advocatícios",
          cnae: "6911-7/01",
          servicos: ["contabil", "fiscal", "folha", "financeiro"],
          logradouro: "Quadra 104 Norte, Avenida LO 2 (fictícia)",
          numero: "45",
          complemento: "Sala 302",
          bairro: "Plano Diretor Norte",
          cidade: "Palmas",
          uf: "TO",
          cep: "77006022",
          telefone: "63999995555",
          email: `advocacia@${opcoes.dominio}`,
          contador_responsavel_id: opcoes.contadorId,
          data_inicio_atendimento: opcoes.inicioAtendimento,
          demonstracao: true,
        },
      }),
    ) as string);

  ok("acesso da sócia", await admin.from("empresa_membros").upsert({ empresa_id: empresaId, user_id: idHelena, papel: "cliente_titular", permissoes: opcoes.permissoesTitular, ativo: true }, { onConflict: "empresa_id,user_id" }));
  ok(
    "acesso do associado",
    await admin.from("empresa_membros").upsert({ empresa_id: empresaId, user_id: idLucas, papel: "cliente_colaborador", permissoes: ["empresa.ver", "mensagens.usar"], ativo: true }, { onConflict: "empresa_id,user_id" }),
  );
  await admin.from("empresas").update({ ferramentas_desligadas: ["cte"], contribuinte_iss: true, tem_empregados: true }).eq("id", empresaId);

  // O escritório de contabilidade liga a gestão na modalidade advocacia
  ok("ligar a advocacia", await comoAdmin.rpc("gestao_configurar", { p_empresa_id: empresaId, p_dados: { ativa: true, modalidade: "advocacia", perfil_fiscal: "servicos" } }));

  const helena = await sessao(admin, conexao.url, conexao.publica, `advocacia@${opcoes.dominio}`);
  const lucas = await sessao(admin, conexao.url, conexao.publica, `advogado2@${opcoes.dominio}`);
  const h = hoje();
  try {
    const escritorio: EscritorioDoc = {
      nome: "Martins & Prado Advocacia",
      documento,
      registro_oab: "OAB/TO nº 999 (fictício)",
      endereco: "Quadra 104 Norte, Avenida LO 2 (fictícia), nº 45, Sala 302, Plano Diretor Norte, Palmas/TO, CEP 77006-022",
      cidade: "Palmas/TO",
      telefone: "(63) 99999-5555",
      email: `advocacia@${opcoes.dominio}`,
    };
    ok(
      "configurações do escritório",
      await helena.rpc("adv_configurar", {
        p_empresa_id: empresaId,
        p_dados: {
          nome_escritorio: escritorio.nome,
          registro_oab: escritorio.registro_oab,
          endereco: escritorio.endereco,
          cidade_documentos: escritorio.cidade,
          telefone: "63999995555",
          email: escritorio.email,
        },
      }),
    );

    await semearTimbre(helena, empresaId);

    // Advogados: a sócia (vê tudo), o associado e uma estagiária sem usuário
    const advogado = async (dados: Record<string, unknown>) => {
      const id = ok(`advogado ${dados.nome}`, await helena.rpc("adv_advogado_salvar", { p_empresa_id: empresaId, p_id: null, p_dados: dados })) as string;
      return {
        id,
        nome: dados.nome as string,
        genero: dados.genero as AdvogadoDoc["genero"],
        categoria: (dados.categoria as string) ?? "advogado",
        oab_numero: (dados.oab_numero as string) ?? null,
        oab_uf: (dados.oab_uf as string) ?? null,
        email: (dados.email as string) ?? null,
        telefone: (dados.telefone as string) ?? null,
      } satisfies Advogado;
    };
    const advHelena = await advogado({
      nome: "Helena Martins Carvalho (fictícia)",
      genero: "F",
      categoria: "advogado",
      oab_numero: "99901",
      oab_uf: "TO",
      cpf: cpfValido("528111003"),
      email: `advocacia@${opcoes.dominio}`,
      telefone: "63999995555",
      perfil_id: idHelena,
      ve_todos: true,
    });
    const advLucas = await advogado({
      nome: "Lucas Prado Barreto (fictício)",
      genero: "M",
      categoria: "advogado",
      oab_numero: "99902",
      oab_uf: "TO",
      cpf: cpfValido("528111004"),
      email: `advogado2@${opcoes.dominio}`,
      telefone: "63999995566",
      perfil_id: idLucas,
    });
    await advogado({ nome: "Marina Souza Teles (fictícia)", genero: "F", categoria: "estagiario", oab_numero: "99903E", oab_uf: "TO" });

    // Clientes (com a ciência sobre o tratamento dos dados registrada)
    const cliente = async (quem: SupabaseClient, dados: Record<string, unknown>): Promise<Cliente> => {
      const id = ok(`cliente ${dados.nome}`, await quem.rpc("adv_cliente_salvar", { p_empresa_id: empresaId, p_id: null, p_dados: { consentimento: true, nacionalidade: "brasileira", ...dados } })) as string;
      const { data } = await quem
        .from("adv_clientes")
        .select("tipo_pessoa, nome, documento, genero, nacionalidade, estado_civil, profissao, rg, rg_orgao, email, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf, representante_nome, representante_cpf, representante_cargo")
        .eq("id", id)
        .single();
      return { id, ...(data as unknown as PessoaDoc) };
    };
    const endPalmas = (logradouro: string, numero: string, bairro: string, cep: string) => ({ logradouro, numero, bairro, cep, cidade: "Palmas", uf: "TO" });
    const roberto = await cliente(helena, {
      tipo_pessoa: "PF",
      nome: "Roberto Almeida Fonseca (fictício)",
      documento: cpfValido("528222001"),
      genero: "M",
      nacionalidade: "brasileiro",
      estado_civil: "casado",
      profissao: "comerciante",
      rg: "9900123",
      rg_orgao: "SSP/TO",
      nascimento: "1978-04-12",
      telefone: "63999520101",
      email: `roberto.cliente@${opcoes.dominio}`,
      ...endPalmas("Rua NS 5 (fictícia)", "210", "Plano Diretor Sul", "77020100"),
    });
    const joana = await cliente(lucas, {
      tipo_pessoa: "PF",
      nome: "Joana Ribeiro Matos (fictícia)",
      documento: cpfValido("528222002"),
      genero: "F",
      estado_civil: "solteiro",
      profissao: "operadora de caixa",
      rg: "9900456",
      rg_orgao: "SSP/TO",
      nascimento: "1995-09-30",
      telefone: "63999520202",
      ...endPalmas("Rua 7 (fictícia)", "88", "Taquaralto", "77060010"),
    });
    const boaSafra = await cliente(helena, {
      tipo_pessoa: "PJ",
      nome: "Distribuidora Boa Safra Ltda (fictícia)",
      documento: cnpjValido("889911000001"),
      telefone: "63999520303",
      email: `boasafra.cliente@${opcoes.dominio}`,
      representante_nome: "Sérgio Nogueira Prado (fictício)",
      representante_cpf: cpfValido("528222003"),
      representante_cargo: "sócio-administrador",
      ...endPalmas("Avenida Tocantins (fictícia)", "1500", "Setor Industrial", "77064000"),
    });
    const marisa = await cliente(helena, {
      tipo_pessoa: "PF",
      nome: "Marisa Coutinho Lemos (fictícia)",
      documento: cpfValido("528222004"),
      genero: "F",
      estado_civil: "casado",
      profissao: "professora",
      rg: "9900789",
      rg_orgao: "SSP/TO",
      nascimento: "1984-01-22",
      telefone: "63999520404",
      ...endPalmas("Quadra 405 Sul, Alameda 3 (fictícia)", "12", "Plano Diretor Sul", "77015450"),
    });

    // Processos (o número tem o dígito verificador do CNJ) e partes
    const processo = async (
      quem: SupabaseClient,
      dados: Record<string, unknown> & { titulo: string; area: string; responsavel: Advogado; equipe?: Advogado[] },
      parte?: Record<string, unknown> & { nome: string },
    ): Promise<Processo> => {
      const { responsavel, equipe = [], ...resto } = dados;
      const id = ok(
        `processo ${dados.titulo}`,
        await quem.rpc("adv_processo_salvar", { p_empresa_id: empresaId, p_id: null, p_dados: { ...resto, responsavel_id: responsavel.id, equipe: equipe.map((a) => a.id) } }),
      ) as string;
      let doc: PessoaDoc | null = null;
      if (parte) {
        ok(`parte ${parte.nome}`, await quem.rpc("adv_parte_salvar", { p_processo_id: id, p_id: null, p_dados: { papel: "contraria", ...parte } }));
        doc = {
          tipo_pessoa: (parte.tipo_pessoa as "PF" | "PJ") ?? "PF",
          nome: parte.nome,
          documento: (parte.documento as string) ?? null,
          genero: (parte.genero as PessoaDoc["genero"]) ?? null,
          nacionalidade: (parte.nacionalidade as string) ?? null,
          estado_civil: (parte.estado_civil as PessoaDoc["estado_civil"]) ?? null,
          profissao: (parte.profissao as string) ?? null,
          logradouro: (parte.logradouro as string) ?? null,
          numero: (parte.numero as string) ?? null,
          complemento: null,
          bairro: (parte.bairro as string) ?? null,
          cidade: (parte.cidade as string) ?? null,
          uf: (parte.uf as string) ?? null,
          cep: (parte.cep as string) ?? null,
        };
      }
      return {
        id,
        numero: (resto.numero as string) ?? null,
        titulo: dados.titulo,
        area: dados.area,
        classe: (resto.classe as string) ?? null,
        assunto: (resto.assunto as string) ?? null,
        orgao: (resto.orgao as string) ?? null,
        comarca: (resto.comarca as string) ?? null,
        uf: (resto.uf as string) ?? null,
        tribunal: (resto.tribunal as string) ?? null,
        valor_causa: (resto.valor_causa as string) ?? null,
        responsavel,
        equipe,
        parte: doc,
      };
    };
    const andamentos = async (quem: SupabaseClient, p: Processo, lista: [string, string, string][]) => {
      for (const [data, tipo, descricao] of lista) {
        ok(`andamento ${p.titulo}`, await quem.rpc("adv_andamento_registrar", { p_processo_id: p.id, p_dados: { data, tipo, descricao } }));
      }
    };

    const pRoberto = await processo(
      helena,
      {
        tipo: "judicial",
        cliente_id: roberto.id,
        numero: cnj("0004821", "2026", "8", "27", "2729"),
        titulo: "Indenização por danos materiais e morais — atraso na entrega do imóvel",
        area: "civel",
        classe: "Procedimento Comum Cível",
        assunto: "Indenização por Dano Material; Indenização por Dano Moral",
        orgao: "2ª Vara Cível da Comarca de Palmas",
        comarca: "Palmas",
        uf: "TO",
        tribunal: "TJTO",
        polo: "ativo",
        valor_causa: "85000.00",
        fase: "conhecimento",
        situacao: "ativo",
        distribuido_em: "2026-09-15",
        observacoes: "Contrato de compra e venda na planta; entrega prevista para março de 2026, ainda não entregue. (DEMONSTRAÇÃO)",
        responsavel: advHelena,
        equipe: [advLucas],
      },
      {
        tipo_pessoa: "PJ",
        nome: "Construtora Horizonte Ltda (fictícia)",
        documento: cnpjValido("889911000002"),
        advogado_nome: "Fábio Teixeira Lima (fictício)",
        advogado_oab: "OAB/TO 99950",
        ...endPalmas("Avenida JK (fictícia)", "900", "Plano Diretor Sul", "77015200"),
      },
    );
    await andamentos(helena, pRoberto, [
      ["2026-09-15", "protocolo", "Petição inicial protocolada com os documentos do contrato e as fotos da obra. (DEMONSTRAÇÃO)"],
      ["2026-09-22", "despacho", "Recebida a inicial. Designada audiência de conciliação (art. 334 do CPC) e determinada a citação da ré."],
      ["2026-11-10", "audiencia", "Audiência de conciliação: a ré não apresentou proposta. Prazo de contestação corre a partir de hoje."],
    ]);
    await andamentos(lucas, pRoberto, [["2026-11-28", "publicacao", "Juntada a contestação da construtora. Intimação para réplica em 15 dias úteis."]]);

    const pJoana = await processo(
      lucas,
      {
        tipo: "judicial",
        cliente_id: joana.id,
        numero: cnj("0000917", "2026", "5", "10", "0801"),
        titulo: "Reclamação trabalhista — verbas rescisórias e horas extras",
        area: "trabalhista",
        classe: "Ação Trabalhista - Rito Ordinário",
        assunto: "Verbas Rescisórias; Horas Extras",
        orgao: "1ª Vara do Trabalho de Palmas",
        comarca: "Palmas",
        uf: "TO",
        tribunal: "TRT10",
        polo: "ativo",
        valor_causa: "38500.00",
        fase: "conhecimento",
        situacao: "ativo",
        distribuido_em: "2026-10-20",
        responsavel: advLucas,
      },
      { tipo_pessoa: "PJ", nome: "Supermercado Bom Preço Ltda (fictício)", documento: cnpjValido("889911000003"), ...endPalmas("Avenida Teotônio Segurado (fictícia)", "3000", "Plano Diretor Sul", "77021000") },
    );
    await andamentos(lucas, pJoana, [
      ["2026-10-20", "protocolo", "Reclamação distribuída. (DEMONSTRAÇÃO)"],
      ["2026-11-05", "despacho", `Designada audiência inicial para ${somarDias(h, 47)} às 9h, na 1ª Vara do Trabalho.`],
    ]);

    const pBoaSafra = await processo(
      helena,
      {
        tipo: "judicial",
        cliente_id: boaSafra.id,
        numero: cnj("0002390", "2026", "8", "27", "2729"),
        titulo: "Execução de título extrajudicial — duplicatas não pagas",
        area: "empresarial",
        classe: "Execução de Título Extrajudicial",
        assunto: "Duplicata",
        orgao: "1ª Vara Cível da Comarca de Palmas",
        comarca: "Palmas",
        uf: "TO",
        tribunal: "TJTO",
        polo: "ativo",
        valor_causa: "46230.50",
        fase: "execucao",
        situacao: "ativo",
        distribuido_em: "2026-06-03",
        responsavel: advHelena,
      },
      { tipo_pessoa: "PJ", nome: "Mercado Central Palmas Ltda (fictício)", documento: cnpjValido("889911000004"), ...endPalmas("Rua 15 (fictícia)", "77", "Aureny I", "77062000") },
    );
    await andamentos(helena, pBoaSafra, [
      ["2026-06-03", "protocolo", "Execução distribuída com as duplicatas e os comprovantes de entrega das mercadorias. (DEMONSTRAÇÃO)"],
      ["2026-07-15", "decisao", "Determinada a citação do executado para pagar em 3 dias; honorários fixados em 10%."],
      ["2026-10-01", "andamento", "Bloqueio on-line (SISBAJUD) parcialmente positivo: R$ 12.400,00."],
      ["2026-11-18", "nota", "O cliente autorizou proposta de acordo em até 6 parcelas, sem desconto no principal."],
    ]);

    const pMarisa = await processo(
      helena,
      {
        tipo: "judicial",
        cliente_id: marisa.id,
        titulo: "Divórcio consensual",
        area: "familia",
        classe: "Divórcio Consensual",
        comarca: "Palmas",
        uf: "TO",
        tribunal: "TJTO",
        polo: "ativo",
        fase: "inicial",
        situacao: "ativo",
        responsavel: advHelena,
      },
      { tipo_pessoa: "PF", nome: "Paulo Henrique Lemos (fictício)", documento: cpfValido("528222005"), genero: "M", nacionalidade: "brasileiro", estado_civil: "casado", profissao: "engenheiro civil", ...endPalmas("Quadra 405 Sul, Alameda 3 (fictícia)", "12", "Plano Diretor Sul", "77015450") },
    );
    await andamentos(helena, pMarisa, [["2026-11-25", "nota", "Reunião com os cônjuges: partilha do apartamento e guarda compartilhada do filho. Aguardando a certidão de casamento atualizada. (DEMONSTRAÇÃO)"]]);

    const pEncerrado = await processo(
      lucas,
      {
        tipo: "judicial",
        numero: cnj("0001145", "2026", "8", "27", "2729"),
        titulo: "Cobrança indevida de serviço de telefonia — danos morais",
        area: "consumidor",
        classe: "Procedimento do Juizado Especial Cível",
        assunto: "Cobrança indevida",
        orgao: "Juizado Especial Cível de Palmas",
        comarca: "Palmas",
        uf: "TO",
        tribunal: "TJTO",
        polo: "ativo",
        valor_causa: "8000.00",
        fase: "encerrado",
        situacao: "encerrado",
        distribuido_em: "2026-03-10",
        cliente_id: roberto.id,
        responsavel: advLucas,
      },
      { tipo_pessoa: "PJ", nome: "Telefonia Conecta S.A. (fictícia)", documento: cnpjValido("889911000005") },
    );
    await andamentos(lucas, pEncerrado, [
      ["2026-03-10", "protocolo", "Pedido inicial no Juizado. (DEMONSTRAÇÃO)"],
      ["2026-06-18", "sentenca", "Sentença de procedência: cancelamento da cobrança e R$ 4.000,00 de danos morais."],
      ["2026-08-30", "andamento", "Pagamento depositado e alvará levantado. Processo arquivado."],
    ]);

    // Modelo próprio: a procuração do jeito do escritório
    const procuracao = modeloPronto("procuracao")!;
    const modeloProprio = ok(
      "modelo próprio",
      await helena.rpc("adv_modelo_salvar", {
        p_empresa_id: empresaId,
        p_id: null,
        p_dados: {
          titulo: "Procuração ad judicia et extra (do escritório)",
          categoria: "contratacao",
          descricao: "A procuração que o escritório usa, já com a finalidade padrão.",
          conteudo: procuracao.conteudo.replace("[DESCREVER A FINALIDADE, SE HOUVER]", "atuar em quaisquer processos e procedimentos de interesse do(a) outorgante, judiciais ou administrativos"),
          base_codigo: "procuracao",
          ativo: true,
        },
      }),
    ) as string;

    // Documentos pelas regras de preenchimento do portal
    const dadosPara = (autor: Advogado, c: Cliente, p: Processo | null): DadosPreenchimento => {
      let equipe: AdvogadoDoc[] = [autor];
      if (p) {
        const lista: AdvogadoDoc[] = [p.responsavel, ...p.equipe];
        if (!lista.some((a) => a.nome === autor.nome)) lista.unshift(autor);
        equipe = lista.filter((a) => a.categoria === "advogado");
      }
      return {
        cliente: c,
        parte: p?.parte ?? null,
        processo: p ? { numero: p.numero, titulo: p.titulo, area: p.area, classe: p.classe, assunto: p.assunto, orgao: p.orgao, comarca: p.comarca, uf: p.uf, tribunal: p.tribunal, valor_causa: p.valor_causa } : null,
        advogado: autor,
        equipe,
        escritorio,
        hoje: h,
      };
    };
    const documentoNovo = async (
      quem: SupabaseClient,
      autor: Advogado,
      c: Cliente,
      p: Processo | null,
      modelo: { codigo?: string; id?: string; titulo: string; conteudo: string; categoria: string },
      completar?: Record<string, string>,
    ) => {
      const conteudo = preencher(modelo.conteudo, dadosPara(autor, c, p));
      const titulo = `${modelo.titulo.replace(" (do escritório)", "")} — ${c.nome}`.slice(0, 200);
      const id = ok(
        `documento ${modelo.titulo}`,
        await quem.rpc("adv_documento_salvar", {
          p_empresa_id: empresaId,
          p_id: null,
          p_dados: {
            cliente_id: c.id,
            processo_id: p?.id ?? "",
            modelo_codigo: modelo.codigo ?? "",
            modelo_id: modelo.id ?? "",
            categoria: modelo.categoria,
            titulo,
            conteudo,
          },
        }),
      ) as string;
      let final = conteudo;
      if (completar && Object.keys(completar).length) {
        // O advogado completa o que ficou destacado (vira a versão 2)
        for (const [de, para] of Object.entries(completar)) final = final.split(de).join(para);
        ok(`revisão ${modelo.titulo}`, await quem.rpc("adv_documento_salvar", { p_empresa_id: empresaId, p_id: id, p_dados: { titulo, conteudo: final } }));
      }
      if (!pendencias(final).length && completar !== undefined) ok(`final ${modelo.titulo}`, await quem.rpc("adv_documento_status", { p_id: id, p_status: "final" }));
      return id;
    };
    const pronto = (codigo: string) => {
      const m = modeloPronto(codigo)!;
      return { codigo: m.codigo, titulo: m.titulo, conteudo: m.conteudo, categoria: m.categoria };
    };

    // Sócia: procuração (modelo próprio) e contrato de honorários do Roberto, finais
    await documentoNovo(
      helena,
      advHelena,
      roberto,
      pRoberto,
      { id: modeloProprio, titulo: "Procuração ad judicia et extra (do escritório)", conteudo: procuracao.conteudo.replace("[DESCREVER A FINALIDADE, SE HOUVER]", "atuar em quaisquer processos e procedimentos de interesse do(a) outorgante, judiciais ou administrativos"), categoria: "contratacao" },
      {},
    );
    await documentoNovo(helena, advHelena, roberto, pRoberto, pronto("contrato_honorarios"), {
      "[DESCREVER O SERVIÇO: AÇÃO, DEFESA, CONSULTORIA]": "propositura e acompanhamento, até o trânsito em julgado, da ação de indenização contra a Construtora Horizonte Ltda (fictícia)",
      "[VALOR E EXTENSO]": "R$ 6.000,00 (seis mil reais)",
      "[NÚMERO DE PARCELAS E VENCIMENTOS]": "6 (seis) parcelas mensais de R$ 1.000,00, vencendo a primeira na assinatura",
      "[PERCENTUAL]": "20% (vinte por cento)",
    });
    // Petição inicial: o texto dos fatos já escrito, o resto ainda pendente (rascunho)
    await documentoNovo(helena, advHelena, roberto, pRoberto, pronto("inicial_civel"), {
      "[NOME DA AÇÃO]": "AÇÃO DE INDENIZAÇÃO POR DANOS MATERIAIS E MORAIS",
      "[DESCREVER OS FATOS EM ORDEM CRONOLÓGICA]":
        "Em janeiro de 2024, o autor comprou da ré um apartamento na planta, com entrega prevista para março de 2026. Até hoje o imóvel não foi entregue, sem justificativa, e o autor continua pagando aluguel. (DEMONSTRAÇÃO — texto fictício)",
    });
    // Associado: declaração de hipossuficiência (final) e a inicial trabalhista (rascunho) da Joana
    await documentoNovo(lucas, advLucas, joana, pJoana, pronto("declaracao_hipossuficiencia"), {});
    await documentoNovo(lucas, advLucas, joana, pJoana, pronto("inicial_trabalhista"));
    // Boa Safra: termo LGPD (final), notificação (rascunho) e relatório ao cliente (final)
    await documentoNovo(helena, advHelena, boaSafra, null, pronto("termo_lgpd"), {});
    await documentoNovo(helena, advHelena, boaSafra, null, pronto("notificacao_extrajudicial"));
    await documentoNovo(helena, advHelena, boaSafra, pBoaSafra, pronto("relatorio_andamento"), {
      "[RESUMIR EM LINGUAGEM SIMPLES O QUE ACONTECEU DESDE O ÚLTIMO CONTATO]": "O juiz mandou bloquear valores nas contas do devedor e foram encontrados R$ 12.400,00. Esse dinheiro fica reservado no processo até a decisão sobre o levantamento.",
      "[EXPLICAR O QUE VAI ACONTECER E OS PRAZOS PREVISTOS]": "Vamos propor ao devedor um acordo em até 6 parcelas, como combinado. Se ele não aceitar em 15 dias, pediremos a penhora de outros bens.",
      '[DOCUMENTOS OU INFORMAÇÕES, OU "NADA NO MOMENTO"]': "nada no momento",
    });
    // Divórcio: a inicial começada (rascunho com as pendências do casal)
    await documentoNovo(helena, advHelena, marisa, pMarisa, pronto("inicial_divorcio_consensual"));
  } finally {
    await helena.auth.signOut();
    await lucas.auth.signOut();
  }
  return true;
}
