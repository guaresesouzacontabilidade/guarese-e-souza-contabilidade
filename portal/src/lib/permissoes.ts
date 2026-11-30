/** Catálogo de permissões (espelha app.permissoes_validas() no banco). */
export const TODAS_PERMISSOES = [
  "empresa.ver",
  "empresa.editar",
  "usuarios.gerenciar",
  "documentos.ver",
  "documentos.enviar",
  "documentos.baixar",
  "documentos.revisar",
  "documentos.publicar",
  "checklist.gerenciar",
  "financeiro.ver",
  "financeiro.editar",
  "financeiro.importar",
  "financeiro.baixar",
  "financeiro.estornar",
  "financeiro.aprovar",
  "financeiro.exportar",
  "conciliacao.executar",
  "relatorios.ver",
  "relatorios.publicar",
  "fechamento.gerenciar",
  "fechamento.reabrir",
  "mensagens.usar",
  "calculos.ver",
  "calculos.gerenciar",
  "colaboradores.gerenciar",
  "certificado.gerenciar",
  "auditor.ver",
  "auditor.gerenciar",
  "maquininhas.ver",
  "maquininhas.gerenciar",
  "nfse.emitir",
  "nfse.configurar",
  "nfe.emitir",
  "nfe.configurar",
  "gestao.vender",
  "gestao.gerenciar",
  "gestao.custos",
  "gestao.cancelar",
  "gestao.alterar",
  "cte.emitir",
  "cte.configurar",
  "escalas.ver",
  "escalas.gerenciar",
  "rh.gerenciar",
  "rh.tarefas",
  "os.operar",
  "os.gerenciar",
  "compras.gerenciar",
  "compras.aprovar",
] as const;

export type Permissao = (typeof TODAS_PERMISSOES)[number];

export const PERMISSOES_EXCLUSIVAS_EQUIPE: Permissao[] = [
  "documentos.revisar",
  "documentos.publicar",
  "checklist.gerenciar",
  "relatorios.publicar",
  "fechamento.gerenciar",
  "fechamento.reabrir",
  "calculos.gerenciar",
  "auditor.gerenciar",
  "nfse.configurar",
  "nfe.configurar",
  "cte.configurar",
];

export const GRUPOS_PERMISSOES: { grupo: string; itens: { chave: Permissao; rotulo: string; descricao: string }[] }[] = [
  {
    grupo: "Empresa",
    itens: [
      { chave: "empresa.ver", rotulo: "Visualizar", descricao: "Ver o cadastro da empresa." },
      { chave: "empresa.editar", rotulo: "Editar cadastro", descricao: "Alterar dados cadastrais e contatos." },
      { chave: "usuarios.gerenciar", rotulo: "Gerenciar usuários", descricao: "Convidar e revogar acessos." },
      {
        chave: "certificado.gerenciar",
        rotulo: "Certificado e notas automáticas",
        descricao: "Cadastrar ou remover o certificado digital A1 e configurar a busca automática de notas.",
      },
    ],
  },
  {
    grupo: "Documentos",
    itens: [
      { chave: "documentos.ver", rotulo: "Visualizar", descricao: "Ver a lista e o andamento dos documentos." },
      { chave: "documentos.enviar", rotulo: "Enviar", descricao: "Enviar documentos e responder pendências." },
      { chave: "documentos.baixar", rotulo: "Baixar", descricao: "Abrir e baixar arquivos." },
      { chave: "documentos.revisar", rotulo: "Aprovar (conferência)", descricao: "Conferir, aprovar e pedir correções." },
      { chave: "documentos.publicar", rotulo: "Publicar ao cliente", descricao: "Disponibilizar guias, folhas e relatórios." },
      { chave: "checklist.gerenciar", rotulo: "Gerenciar checklist", descricao: "Configurar itens e revisar “não se aplica”." },
    ],
  },
  {
    grupo: "Financeiro",
    itens: [
      { chave: "financeiro.ver", rotulo: "Visualizar", descricao: "Ver painel, lançamentos e saldos." },
      { chave: "financeiro.editar", rotulo: "Lançar e editar", descricao: "Registrar, parcelar, renegociar e alterar contas a pagar e a receber." },
      { chave: "financeiro.baixar", rotulo: "Baixar (pagar/receber)", descricao: "Registrar pagamentos e recebimentos, inteiros ou em parte." },
      { chave: "financeiro.estornar", rotulo: "Estornar", descricao: "Desfazer um pagamento ou recebimento, com justificativa guardada no histórico." },
      { chave: "financeiro.aprovar", rotulo: "Aprovar pagamentos", descricao: "Aprovar ou reprovar pagamentos que pedem aprovação (faixas de valor nas Configurações)." },
      { chave: "financeiro.exportar", rotulo: "Exportar", descricao: "Baixar planilhas e relatórios do financeiro." },
      { chave: "financeiro.importar", rotulo: "Importar", descricao: "Importar extratos e planilhas." },
      { chave: "conciliacao.executar", rotulo: "Conciliar", descricao: "Confirmar e desfazer conciliações." },
    ],
  },
  {
    grupo: "Relatórios e fechamento",
    itens: [
      { chave: "relatorios.ver", rotulo: "Visualizar relatórios", descricao: "Consultar e baixar relatórios." },
      { chave: "relatorios.publicar", rotulo: "Publicar relatórios", descricao: "Revisar e publicar relatórios." },
      { chave: "fechamento.gerenciar", rotulo: "Conduzir fechamento", descricao: "Executar as etapas do fechamento mensal." },
      { chave: "fechamento.reabrir", rotulo: "Reabrir competência", descricao: "Reabrir competência fechada (com justificativa)." },
    ],
  },
  {
    grupo: "Cálculos",
    itens: [
      { chave: "calculos.ver", rotulo: "Previsões e simulações", descricao: "Ver a previsão de impostos e simular rescisões." },
      { chave: "colaboradores.gerenciar", rotulo: "Cadastrar colaboradores", descricao: "Cadastrar e alterar os colaboradores (salário, admissão)." },
      { chave: "calculos.gerenciar", rotulo: "Configurar cálculos", descricao: "Definir parâmetros, receitas informadas e ajustes da previsão." },
    ],
  },
  {
    grupo: "Auditor fiscal",
    itens: [
      { chave: "auditor.ver", rotulo: "Economia de impostos", descricao: "Ver as oportunidades de economia que o escritório publicou e pedir que ele cuide delas." },
      { chave: "auditor.gerenciar", rotulo: "Conduzir o auditor", descricao: "Analisar as notas, revisar os achados e publicar ao cliente." },
    ],
  },
  {
    grupo: "Maquininhas",
    itens: [
      { chave: "maquininhas.ver", rotulo: "Conferência das taxas", descricao: "Ver as vendas das maquininhas e as taxas cobradas acima do contrato." },
      {
        chave: "maquininhas.gerenciar",
        rotulo: "Contratos e relatórios",
        descricao: "Cadastrar os contratos com as taxas combinadas e conferir as colunas dos relatórios de vendas.",
      },
    ],
  },
  {
    grupo: "Notas de serviço",
    itens: [
      { chave: "nfse.emitir", rotulo: "Emitir notas", descricao: "Pedir notas fiscais de serviço (emitidas na hora pelo Emissor Nacional), baixar e cancelar." },
      {
        chave: "nfse.configurar",
        rotulo: "Configurar a emissão",
        descricao: "Cadastrar os serviços e códigos de tributação, a numeração e ligar a emissão da empresa.",
      },
    ],
  },
  {
    grupo: "Notas de produto (NF-e)",
    itens: [
      {
        chave: "nfe.emitir",
        rotulo: "Emitir NF-e",
        descricao: "Emitir notas de produto com as operações cadastradas pelo escritório, cadastrar clientes e transportadores, cancelar e corrigir (carta de correção).",
      },
      {
        chave: "nfe.configurar",
        rotulo: "Configurar a NF-e",
        descricao: "Cadastrar as inscrições e séries, os produtos e as operações (CFOP, CST, alíquotas, IBS/CBS, DIFAL, FETHAB), anexar as guias e ligar a emissão.",
      },
    ],
  },
  {
    grupo: "Conhecimento de transporte (CT-e)",
    itens: [
      {
        chave: "cte.emitir",
        rotulo: "Emitir CT-e",
        descricao: "Emitir CT-e do frete com as operações cadastradas pelo escritório, cadastrar clientes, cancelar e corrigir (carta de correção).",
      },
      {
        chave: "cte.configurar",
        rotulo: "Configurar o CT-e",
        descricao: "Escolher o estabelecimento, a série e o RNTRC, cadastrar as operações do frete (CFOP, ICMS e IBS/CBS) e ligar a emissão.",
      },
    ],
  },
  {
    grupo: "Gestão da loja",
    itens: [
      {
        chave: "gestao.vender",
        rotulo: "Vender no caixa",
        descricao: "Abrir e fechar o próprio caixa, vender, fazer orçamentos, sangrias e suprimentos (só nas empresas com a gestão da loja contratada).",
      },
      {
        chave: "gestao.gerenciar",
        rotulo: "Gerenciar a loja",
        descricao: "Cadastrar produtos e preços, lançar estoque e inventário, cadastrar vendedores e comissões, dar descontos sem limite, ver os relatórios e as configurações da loja.",
      },
      {
        chave: "gestao.custos",
        rotulo: "Ver custos e margens",
        descricao: "Ver o custo de compra, o custo médio, a margem e o valor do estoque, a tabela de preços, a análise do estoque e dar entrada de mercadorias por nota. Sem ela, quem gerencia a loja não vê nenhum custo.",
      },
      {
        chave: "gestao.cancelar",
        rotulo: "Cancelar vendas e orçamentos",
        descricao: "Autorizar, com o próprio nome e a senha do portal, o cancelamento de vendas e orçamentos pedido no caixa. Sem essa autorização, ninguém cancela.",
      },
      {
        chave: "gestao.alterar",
        rotulo: "Alterar vendas do dia",
        descricao: "Corrigir preço, desconto, quantidade e pagamento de uma venda no mesmo dia em que foi feita (com o caixa dela aberto e sem nota fiscal). Fica registrado quem alterou, o motivo e como era antes, e o dono é avisado.",
      },
    ],
  },
  {
    grupo: "Pedidos de compra",
    itens: [
      {
        chave: "compras.gerenciar",
        rotulo: "Lançar pedidos de compra",
        descricao: "Lançar o pedido (orçamento) do fornecedor, mandar para aprovação e ligar a nota de compra quando a mercadoria chegar. Inclui ver custos.",
      },
      {
        chave: "compras.aprovar",
        rotulo: "Aprovar pedidos de compra",
        descricao: "Aprovar ou reprovar os pedidos. Aprovado, o pedido vira contas a pagar ao fornecedor.",
      },
    ],
  },
  {
    grupo: "Gestão de RH",
    itens: [
      {
        chave: "rh.gerenciar",
        rotulo: "Gerenciar a equipe e as tarefas",
        descricao: "Cadastrar funcionários e cargos, criar as tarefas recorrentes, atribuir a cada funcionário e acompanhar o andamento de todos.",
      },
      {
        chave: "rh.tarefas",
        rotulo: "Fazer as próprias tarefas",
        descricao: "Ver e concluir as tarefas atribuídas a ele no quadro (o cadastro do funcionário precisa estar ligado a este acesso).",
      },
    ],
  },
  {
    grupo: "Escalas de trabalho",
    itens: [
      { chave: "escalas.ver", rotulo: "Ver escalas", descricao: "Ver as escalas de horário publicadas (dá para liberar ao gerente da loja)." },
      {
        chave: "escalas.gerenciar",
        rotulo: "Montar escalas",
        descricao: "Cadastrar os funcionários da escala, montar, conferir com a CLT, pedir ajuda ao assistente de IA e publicar.",
      },
    ],
  },
  {
    grupo: "Ordens de serviço",
    itens: [
      { chave: "os.operar", rotulo: "Operar a esteira", descricao: "Abrir ordens de serviço, mover na esteira, pausar, avisar o cliente e entregar." },
      {
        chave: "os.gerenciar",
        rotulo: "Gerenciar as OS",
        descricao: "Cadastrar os serviços com o tempo estimado e a equipe, configurar o horário, cancelar OS e ver o relatório de desempenho.",
      },
    ],
  },
  {
    grupo: "Comunicação",
    itens: [{ chave: "mensagens.usar", rotulo: "Mensagens", descricao: "Usar a central de mensagens." }],
  },
];

export const PERMISSOES_PADRAO: Record<"equipe" | "cliente_titular" | "cliente_colaborador", Permissao[]> = {
  equipe: TODAS_PERMISSOES.filter((p) => p !== "fechamento.reabrir" && p !== "gestao.cancelar" && p !== "gestao.alterar" && p !== "compras.aprovar"),
  cliente_titular: [
    "empresa.ver", "usuarios.gerenciar", "documentos.ver", "documentos.enviar", "documentos.baixar",
    "financeiro.ver", "financeiro.editar", "financeiro.importar", "financeiro.baixar", "financeiro.estornar", "financeiro.aprovar", "financeiro.exportar",
    "relatorios.ver", "mensagens.usar",
    "calculos.ver", "colaboradores.gerenciar", "certificado.gerenciar", "auditor.ver",
    "maquininhas.ver", "maquininhas.gerenciar", "nfse.emitir", "nfe.emitir",
    "gestao.vender", "gestao.gerenciar", "gestao.custos", "gestao.cancelar", "gestao.alterar", "cte.emitir", "escalas.ver", "escalas.gerenciar", "rh.gerenciar", "rh.tarefas",
    "os.operar", "os.gerenciar", "compras.gerenciar", "compras.aprovar",
  ],
  cliente_colaborador: ["empresa.ver", "documentos.ver", "documentos.enviar", "mensagens.usar", "rh.tarefas"],
};

export const ROTULO_PAPEL: Record<string, string> = {
  admin: "Administrador do escritório",
  equipe: "Equipe contábil",
  cliente_titular: "Cliente empresário",
  cliente_colaborador: "Colaborador do cliente",
  cliente: "Cliente",
};
