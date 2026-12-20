import {
  BellRing,
  Settings2,
  ChartLine,
  ArrowDownToLine,
  ArrowUpFromLine,
  Activity,
  LifeBuoy,
  LayoutDashboard,
  LayoutGrid,
  PackageCheck,
  Building2,
  FileInput,
  FolderOpen,
  ListChecks,
  Wallet,
  GitCompareArrows,
  CalendarCheck,
  FileBarChart,
  MessagesSquare,
  Users,
  BriefcaseBusiness,
  Settings,
  Upload,
  Home,
  ShieldCheck,
  CalendarClock,
  Calculator,
  CalendarX2,
  CalendarDays,
  ClipboardList,
  CloudDownload,
  ScanSearch,
  PiggyBank,
  CreditCard,
  FileSignature,
  Gauge,
  Landmark,
  ReceiptText,
  Receipt,
  Store,
  ShoppingCart,
  Boxes,
  Banknote,
  Truck,
  UserRound,
  Contact,
  MapPinned,
  Route,
  Inbox,
  BedDouble,
  CalendarRange,
  DoorOpen,
  UtensilsCrossed,
  ConciergeBell,
  Soup,
  PawPrint,
  Stethoscope,
  Syringe,
  Lightbulb,
  ClipboardClock,
  HandCoins,
  BookOpenCheck,
  FileSpreadsheet,
  type LucideIcon,
  SquareKanban,
  ChartColumn,
  Wrench,
  Scale,
  Gavel,
  FilePen,
  BookCopy,
} from "lucide-react";
import type { Permissao } from "@/lib/permissoes";
import { ferramentaDaRota } from "@/lib/empresas/ferramentas";

export interface ItemMenu {
  rotulo: string;
  href: string;
  icone: LucideIcon;
  exato?: boolean;
  /** Outros endereços que também marcam este item (telas da mesma seção). */
  tambem?: string[];
}

export interface EmpresaMenu {
  id: string;
  nome: string;
  documento: string;
  papel: string;
  permissoes: Permissao[];
  demonstracao: boolean;
  /** Gestão da loja ligada para a empresa. */
  loja: boolean;
  /** Modalidade da gestão: loja completa, só notas e transporte, hotel, clínica veterinária, fisioterapia ou advocacia. */
  modalidade: "loja" | "notas" | "hotel" | "veterinaria" | "fisioterapia" | "advocacia" | null;
  /** CT-e configurado pelo escritório (ligado ou em conferência). */
  cte?: boolean;
  /** Tem caminhões cadastrados (rentabilidade da frota). */
  frota?: boolean;
  /** Endereço da logo da empresa (rota protegida), quando cadastrada. */
  logo?: string | null;
  /** Ferramentas desligadas pelo escritório (somem do menu). */
  desligadas?: string[];
  /** O usuário está ligado a um cadastro de funcionário (vê "Minhas tarefas"). */
  rhFuncionario?: boolean;
}

export interface GrupoMenu {
  /** Identificador estável (guarda o grupo aberto no menu). */
  id: string;
  rotulo: string;
  icone: LucideIcon;
  itens: ItemMenu[];
  /** Seção do menu lateral onde o grupo aparece (título pequeno em maiúsculas). */
  secao?: string;
  /** Os itens aparecem soltos sob o título da seção, sem um grupo que abre e fecha. */
  plano?: boolean;
}

/**
 * Grupos do escritório: as ferramentas que andam juntas ficam no mesmo grupo.
 * "Honorários" (o financeiro do próprio escritório) só aparece para o
 * administrador e quem ele autorizar.
 */
export function gruposEscritorio(admin: boolean, honorarios = false): GrupoMenu[] {
  const grupos: GrupoMenu[] = [
    {
      id: "visao",
      rotulo: "Visão geral",
      icone: LayoutDashboard,
      secao: "Visão geral",
      plano: true,
      itens: [
        { rotulo: "Início", href: "/escritorio", icone: LayoutDashboard, exato: true },
        { rotulo: "Mapa da carteira", href: "/escritorio/mapa", icone: LayoutGrid },
      ],
    },
    { id: "empresas", rotulo: "Empresas", icone: Building2, secao: "Visão geral", itens: [{ rotulo: "Empresas", href: "/escritorio/empresas", icone: Building2 }] },
    {
      id: "atendimento",
      rotulo: "Atendimento",
      icone: Inbox,
      secao: "Atendimento",
      plano: true,
      itens: [
        { rotulo: "Documentos recebidos", href: "/escritorio/documentos", icone: FileInput },
        { rotulo: "Pendências", href: "/escritorio/pendencias", icone: ListChecks },
        { rotulo: "Mensagens", href: "/escritorio/mensagens", icone: MessagesSquare },
        { rotulo: "Solicitações", href: "/escritorio/solicitacoes", icone: ClipboardList },
        { rotulo: "Dúvidas do suporte", href: "/escritorio/suporte", icone: LifeBuoy },
      ],
    },
    {
      id: "prazos",
      rotulo: "Operações",
      icone: CalendarClock,
      secao: "Operações",
      plano: true,
      itens: [
        { rotulo: "Obrigações e prazos", href: "/escritorio/obrigacoes", icone: CalendarClock },
        { rotulo: "Vencimentos", href: "/escritorio/vencimentos", icone: CalendarX2 },
        { rotulo: "Fechamentos", href: "/escritorio/fechamentos", icone: CalendarCheck },
      ],
    },
    {
      id: "notas",
      rotulo: "Notas fiscais",
      icone: ReceiptText,
      secao: "Inteligência fiscal",
      itens: [
        { rotulo: "Notas automáticas", href: "/escritorio/notas-automaticas", icone: CloudDownload },
        { rotulo: "Notas de serviço emitidas", href: "/escritorio/notas-servico", icone: ReceiptText },
        { rotulo: "Notas de produto emitidas", href: "/escritorio/notas-produto", icone: PackageCheck },
        { rotulo: "CT-e emitidos", href: "/escritorio/cte", icone: Route },
      ],
    },
    {
      id: "fiscal",
      rotulo: "Inteligência fiscal",
      icone: Landmark,
      secao: "Inteligência fiscal",
      plano: true,
      itens: [
        { rotulo: "Central fiscal", href: "/escritorio/inteligencia-fiscal", icone: Gauge },
        { rotulo: "Apuração do ICMS", href: "/escritorio/icms", icone: Landmark },
        { rotulo: "Auditor fiscal", href: "/escritorio/auditor-fiscal", icone: ScanSearch },
        { rotulo: "Planejamento tributário", href: "/escritorio/oportunidades", icone: Lightbulb },
        { rotulo: "Maquininhas", href: "/escritorio/maquininhas", icone: CreditCard },
      ],
    },
    {
      id: "financeiro",
      rotulo: "Financeiro",
      icone: Wallet,
      secao: "Financeiro",
      plano: true,
      itens: [
        { rotulo: "Visão financeira", href: "/escritorio/financeiro", icone: Wallet },
        { rotulo: "Recibos de honorários", href: "/escritorio/recibos", icone: Receipt },
        { rotulo: "Conciliação", href: "/escritorio/conciliacao", icone: GitCompareArrows },
        { rotulo: "Relatórios", href: "/escritorio/relatorios", icone: FileBarChart },
      ],
    },
    ...(honorarios
      ? [
          {
            id: "honorarios",
            rotulo: "Honorários",
            icone: HandCoins,
            secao: "Financeiro",
            itens: [
              { rotulo: "Painel dos honorários", href: "/escritorio/honorarios", icone: HandCoins, exato: true },
              { rotulo: "Cobranças", href: "/escritorio/honorarios/cobrancas", icone: Banknote },
              { rotulo: "Clientes e valores", href: "/escritorio/honorarios/fichas", icone: Users },
              { rotulo: "Contratos", href: "/escritorio/honorarios/contratos", icone: FileSignature },
              { rotulo: "Lançamentos do escritório", href: "/escritorio/honorarios/lancamentos", icone: FileSpreadsheet },
              { rotulo: "DRE do escritório", href: "/escritorio/honorarios/dre", icone: BookOpenCheck },
              { rotulo: "Configurações da cobrança", href: "/escritorio/honorarios/configuracoes", icone: Settings },
            ],
          },
        ]
      : []),
    {
      id: "escritorio",
      rotulo: "Administração",
      icone: Users,
      secao: "Administração",
      plano: true,
      itens: [
        { rotulo: "Equipe e permissões", href: "/escritorio/equipe", icone: Users },
        ...(admin
          ? [
              { rotulo: "Configurações", href: "/escritorio/configuracoes", icone: Settings },
              { rotulo: "Auditoria", href: "/escritorio/auditoria", icone: ShieldCheck },
            ]
          : []),
      ],
    },
  ];
  return grupos;
}

/** Grupos da empresa, conforme as permissões de quem acessa (grupo sem item não aparece). */
export function gruposEmpresa(empresa: EmpresaMenu, equipe: boolean): GrupoMenu[] {
  const p = new Set(empresa.permissoes);
  const base = `/e/${empresa.id}`;
  const transporte = empresa.loja && empresa.modalidade === "notas";
  const hotel = empresa.loja && empresa.modalidade === "hotel";
  const clinica = empresa.loja && empresa.modalidade === "veterinaria";
  const fisio = empresa.loja && empresa.modalidade === "fisioterapia";
  const adv = empresa.loja && empresa.modalidade === "advocacia";
  const hospedagem: ItemMenu[] = [];
  const advocacia: ItemMenu[] = [];
  const veterinaria: ItemMenu[] = [];
  const fisioterapia: ItemMenu[] = [];
  const loja: ItemMenu[] = [];
  const estoque: ItemMenu[] = [];
  const servicosOs: ItemMenu[] = [];
  const notas: ItemMenu[] = [];
  const documentos: ItemMenu[] = [];
  const pagamentos: ItemMenu[] = [];
  const financeiro: ItemMenu[] = [];
  const impostos: ItemMenu[] = [];
  const falar: ItemMenu[] = [];
  const equipeEmpresa: ItemMenu[] = [];
  const configuracoes: ItemMenu[] = [];

  if (transporte) {
    if (p.has("nfe.emitir")) notas.push({ rotulo: "Ordens de carregamento", href: `${base}/loja/carregamentos`, icone: Truck });
  } else if (hotel && p.has("gestao.vender")) {
    // Hotel: recepção, governança e conta do hóspede; a loja vira o restaurante e bar
    hospedagem.push({ rotulo: "Painel do hotel", href: `${base}/hotel`, icone: BedDouble, exato: true });
    hospedagem.push({ rotulo: "Mapa de reservas", href: `${base}/hotel/mapa`, icone: CalendarRange });
    hospedagem.push({ rotulo: "Reservas e hospedagens", href: `${base}/hotel/reservas`, icone: ConciergeBell });
    hospedagem.push({ rotulo: "Hóspedes", href: `${base}/hotel/hospedes`, icone: Users });
    hospedagem.push({ rotulo: "Quartos e governança", href: `${base}/hotel/quartos`, icone: DoorOpen });
    hospedagem.push({ rotulo: "Lançar consumo no quarto", href: `${base}/hotel/consumo`, icone: UtensilsCrossed });
    hospedagem.push({ rotulo: "Serviços extras", href: `${base}/hotel/extras`, icone: Soup });
    hospedagem.push({ rotulo: "Caixa do turno", href: `${base}/hotel/caixa`, icone: Banknote });
    if (p.has("gestao.gerenciar")) hospedagem.push({ rotulo: "Relatórios do hotel", href: `${base}/hotel/relatorios`, icone: FileBarChart });
    loja.push({ rotulo: "Painel do restaurante", href: `${base}/loja`, icone: Store, exato: true });
    loja.push({ rotulo: "Vender", href: `${base}/loja/vender`, icone: ShoppingCart });
    loja.push({ rotulo: "Caixa do dia", href: `${base}/loja/caixa`, icone: Banknote });
    loja.push({ rotulo: "Produtos e estoque", href: `${base}/loja/produtos`, icone: Boxes });
    loja.push({ rotulo: "Vendas", href: `${base}/loja/vendas`, icone: ReceiptText });
    if (p.has("gestao.gerenciar")) configuracoes.push({ rotulo: "Configurações do hotel", href: `${base}/hotel/configuracoes`, icone: BedDouble });
  } else if (clinica && p.has("gestao.vender")) {
    // Clínica veterinária: agenda, prontuário, vacinas e contas; a loja vira o pet shop e farmácia
    veterinaria.push({ rotulo: "Painel da clínica", href: `${base}/veterinaria`, icone: PawPrint, exato: true });
    veterinaria.push({ rotulo: "Agenda", href: `${base}/veterinaria/agenda`, icone: CalendarRange });
    veterinaria.push({ rotulo: "Tutores e animais", href: `${base}/veterinaria/pacientes`, icone: Stethoscope });
    veterinaria.push({ rotulo: "Vacinas e retornos", href: `${base}/veterinaria/lembretes`, icone: Syringe });
    veterinaria.push({ rotulo: "Contas da clínica", href: `${base}/veterinaria/contas`, icone: ReceiptText });
    veterinaria.push({ rotulo: "Relatórios da clínica", href: `${base}/veterinaria/relatorios`, icone: FileBarChart });
    loja.push({ rotulo: "Painel do pet shop", href: `${base}/loja`, icone: Store, exato: true });
    loja.push({ rotulo: "Vender", href: `${base}/loja/vender`, icone: ShoppingCart });
    loja.push({ rotulo: "Caixa do dia", href: `${base}/loja/caixa`, icone: Banknote });
    loja.push({ rotulo: "Produtos e estoque", href: `${base}/loja/produtos`, icone: Boxes });
    loja.push({ rotulo: "Vendas", href: `${base}/loja/vendas`, icone: ReceiptText });
    if (p.has("gestao.gerenciar")) configuracoes.push({ rotulo: "Configurações da clínica", href: `${base}/veterinaria/configuracoes`, icone: PawPrint });
  } else if (fisio && p.has("gestao.vender")) {
    // Clínica (fisioterapia e outros serviços): agenda, pacientes (prontuário só para os fisioterapeutas), pacotes e recebimentos
    fisioterapia.push({ rotulo: "Painel da clínica", href: `${base}/fisioterapia`, icone: Activity, exato: true });
    fisioterapia.push({ rotulo: "Agenda", href: `${base}/fisioterapia/agenda`, icone: CalendarRange });
    fisioterapia.push({ rotulo: "Pacientes", href: `${base}/fisioterapia/pacientes`, icone: Users });
    fisioterapia.push({ rotulo: "Recebimentos", href: `${base}/fisioterapia/recebimentos`, icone: ReceiptText });
    if (p.has("gestao.gerenciar")) fisioterapia.push({ rotulo: "Repasse dos profissionais", href: `${base}/fisioterapia/repasse`, icone: HandCoins });
    if (p.has("gestao.vender") || p.has("gestao.gerenciar")) fisioterapia.push({ rotulo: "Relatórios da clínica", href: `${base}/fisioterapia/relatorios`, icone: FileBarChart });
    if (p.has("gestao.gerenciar")) configuracoes.push({ rotulo: "Configurações da clínica", href: `${base}/fisioterapia/configuracoes`, icone: Activity });
  } else if (adv) {
    // Escritório de advocacia: processos e documentos são sigilosos (a equipe da contabilidade não vê)
    if (!equipe) {
      advocacia.push({ rotulo: "Painel do escritório", href: `${base}/advocacia`, icone: Scale, exato: true });
      advocacia.push({ rotulo: "Processos", href: `${base}/advocacia/processos`, icone: Gavel });
      advocacia.push({ rotulo: "Clientes", href: `${base}/advocacia/clientes`, icone: Contact });
      advocacia.push({ rotulo: "Documentos", href: `${base}/advocacia/documentos`, icone: FilePen });
      advocacia.push({ rotulo: "Modelos de documentos", href: `${base}/advocacia/modelos`, icone: BookCopy });
    }
    if (p.has("gestao.gerenciar")) configuracoes.push({ rotulo: "Configurações do escritório", href: `${base}/advocacia/configuracoes`, icone: Scale });
  } else if (empresa.loja && p.has("gestao.vender")) {
    loja.push({ rotulo: "Painel de vendas", href: `${base}/loja`, icone: Store, exato: true });
    loja.push({ rotulo: "Vender", href: `${base}/loja/vender`, icone: ShoppingCart });
    loja.push({ rotulo: "Caixa do dia", href: `${base}/loja/caixa`, icone: Banknote });
    loja.push({ rotulo: "Vendas e orçamentos", href: `${base}/loja/vendas`, icone: ReceiptText });
    loja.push({ rotulo: "Clientes", href: `${base}/loja/clientes`, icone: Contact });
    estoque.push({ rotulo: "Produtos e estoque", href: `${base}/loja/produtos`, icone: Boxes });
    if (p.has("gestao.gerenciar")) estoque.push({ rotulo: "Fornecedores", href: `${base}/loja/fornecedores`, icone: Truck });
    if (p.has("compras.gerenciar")) estoque.push({ rotulo: "Pedidos de compra", href: `${base}/loja/compras`, icone: ClipboardList });
    if (p.has("gestao.gerenciar")) loja.push({ rotulo: "Vendedores", href: `${base}/loja/vendedores`, icone: UserRound });
    loja.push({ rotulo: p.has("gestao.gerenciar") ? "Comissões" : "Minhas comissões", href: `${base}/loja/comissoes`, icone: HandCoins });
  } else if (equipe && p.has("gestao.gerenciar")) {
    configuracoes.push({ rotulo: "Gestão da loja", href: `${base}/loja/configuracoes`, icone: Store });
  }
  if (p.has("nfse.emitir") || p.has("nfse.configurar")) notas.push({ rotulo: "Emitir nota de serviço", href: `${base}/notas-servico`, icone: ReceiptText });
  if (p.has("nfe.emitir") || p.has("nfe.configurar")) notas.push({ rotulo: "Emitir nota de produto", href: `${base}/notas-produto`, icone: PackageCheck });
  // CT-e: para a equipe sempre; para o cliente, quando o escritório configurou o CT-e (transportadoras)
  if (p.has("cte.configurar") || (p.has("cte.emitir") && empresa.cte)) {
    notas.push({ rotulo: "Emitir CT-e (frete)", href: `${base}/cte`, icone: Route });
    notas.push({ rotulo: "MDF-e (manifesto)", href: `${base}/mdfe`, icone: MapPinned });
  }
  if (["nfse.emitir", "nfse.configurar", "nfe.emitir", "nfe.configurar", "cte.emitir", "cte.configurar"].some((x) => p.has(x as Permissao)))
    notas.push({ rotulo: "Relatório de notas emitidas", href: `${base}/relatorio-notas`, icone: FileBarChart });
  if (p.has("certificado.gerenciar") || p.has("documentos.ver")) notas.push({ rotulo: "Notas automáticas", href: `${base}/notas-automaticas`, icone: CloudDownload });

  if (p.has("documentos.enviar")) documentos.push({ rotulo: "Enviar documentos", href: `${base}/enviar`, icone: Upload });
  if (p.has("documentos.ver") || p.has("financeiro.ver")) pagamentos.push({ rotulo: "Calendário", href: `${base}/calendario`, icone: CalendarRange });
  if (p.has("documentos.ver")) {
    documentos.push({ rotulo: equipe ? "Documentos" : "Meus documentos", href: `${base}/documentos`, icone: FolderOpen });
    documentos.push({ rotulo: "Pendências", href: `${base}/pendencias`, icone: ListChecks });
    pagamentos.push({ rotulo: "Agenda de pagamentos", href: `${base}/agenda`, icone: CalendarDays });
    pagamentos.push({ rotulo: "Vencimentos", href: `${base}/vencimentos`, icone: CalendarX2 });
  }
  if (p.has("documentos.ver") || p.has("financeiro.ver")) pagamentos.push({ rotulo: "Meus alertas", href: `${base}/alertas`, icone: BellRing });
  // Cobranças do escritório para a empresa (o cliente que cuida do financeiro)
  if (!equipe && p.has("financeiro.ver")) pagamentos.push({ rotulo: "Honorários do escritório", href: `${base}/honorarios`, icone: HandCoins });
  // Contratos com o escritório: o sócio titular (que assina) e quem cuida do financeiro
  if (!equipe && (empresa.papel === "cliente_titular" || p.has("financeiro.ver"))) documentos.push({ rotulo: "Contratos com o escritório", href: `${base}/contratos`, icone: FileSignature });
  // Financeiro: as 8 seções numa fileira só (cada tela da seção marca a sua aba)
  if (p.has("financeiro.ver")) {
    const f = `${base}/financeiro`;
    financeiro.push(
      { rotulo: "Visão geral", href: f, icone: Wallet, exato: true },
      { rotulo: "Contas a pagar", href: `${f}/pagar`, icone: ArrowUpFromLine, tambem: [`${f}/notas`] },
      { rotulo: "Contas a receber", href: `${f}/receber`, icone: ArrowDownToLine },
      { rotulo: "Caixa e bancos", href: `${f}/caixa`, icone: Landmark, tambem: [`${f}/contas`, `${f}/operacoes`] },
      { rotulo: "Conciliação", href: `${base}/conciliacao`, icone: GitCompareArrows, tambem: [`${f}/importar`] },
      { rotulo: "Fluxo de caixa", href: `${f}/fluxo`, icone: ChartLine },
      { rotulo: "Relatórios", href: `${f}/relatorios`, icone: FileBarChart },
      { rotulo: "Configurações", href: `${f}/configuracoes`, icone: Settings2, tambem: [`${f}/cadastros`, `${f}/recorrencias`] },
    );
  }
  if (p.has("maquininhas.ver")) financeiro.push({ rotulo: "Maquininhas", href: `${base}/maquininhas`, icone: CreditCard });
  // Rentabilidade da frota: transportadoras (CT-e, transporte ou caminhões cadastrados); a equipe vê em todas
  if (p.has("financeiro.ver") && (equipe || empresa.frota || empresa.cte || transporte)) {
    financeiro.push({ rotulo: "Rentabilidade da frota", href: `${base}/frota`, icone: Truck });
  }
  if (p.has("fechamento.gerenciar")) financeiro.push({ rotulo: "Fechamento do mês", href: `${base}/fechamento`, icone: CalendarCheck });
  if (p.has("calculos.ver")) impostos.push({ rotulo: "Cálculos e previsão", href: `${base}/calculos`, icone: Calculator });
  if (p.has("auditor.gerenciar")) impostos.push({ rotulo: "Auditor fiscal", href: `${base}/auditor-fiscal`, icone: ScanSearch });
  else if (p.has("auditor.ver")) impostos.push({ rotulo: "Economia de impostos", href: `${base}/auditor-fiscal`, icone: PiggyBank });
  if (p.has("relatorios.ver")) {
    impostos.push({ rotulo: "Relatórios", href: `${base}/relatorios`, icone: FileBarChart });
    impostos.push({ rotulo: "Declarações", href: `${base}/declaracoes`, icone: FileSignature });
  }
  // Ordens de serviço (esteira, relatório e cadastro dos serviços)
  if (p.has("os.operar")) {
    servicosOs.push({ rotulo: "Esteira de serviços", href: `${base}/os`, icone: SquareKanban, exato: true });
    if (p.has("os.gerenciar")) {
      servicosOs.push({ rotulo: "Relatório das OS", href: `${base}/os/relatorio`, icone: ChartColumn });
      servicosOs.push({ rotulo: "Serviços e equipe", href: `${base}/os/configuracoes`, icone: Wrench });
    }
  }
  // Gestão de RH: funcionários, cargos, escalas e o quadro de tarefas recorrentes
  if (p.has("rh.gerenciar") || p.has("escalas.gerenciar")) equipeEmpresa.push({ rotulo: "Funcionários", href: `${base}/rh/funcionarios`, icone: Users });
  if (p.has("rh.gerenciar")) equipeEmpresa.push({ rotulo: "Cargos", href: `${base}/rh/cargos`, icone: BriefcaseBusiness });
  if (p.has("escalas.gerenciar") || p.has("escalas.ver")) equipeEmpresa.push({ rotulo: "Escalas de trabalho", href: `${base}/escalas`, icone: ClipboardClock });
  if (p.has("rh.gerenciar")) equipeEmpresa.push({ rotulo: "Tarefas da equipe", href: `${base}/rh/tarefas`, icone: SquareKanban });
  else if (p.has("rh.tarefas") && empresa.rhFuncionario) equipeEmpresa.push({ rotulo: "Minhas tarefas", href: `${base}/rh/tarefas`, icone: ListChecks });
  if (p.has("rh.gerenciar") || p.has("escalas.gerenciar")) equipeEmpresa.push({ rotulo: "Relatórios da equipe", href: `${base}/rh/relatorios`, icone: FileBarChart });
  if (p.has("mensagens.usar")) {
    falar.push({ rotulo: "Mensagens", href: `${base}/mensagens`, icone: MessagesSquare });
    falar.push({ rotulo: "Solicitações", href: `${base}/solicitacoes`, icone: ClipboardList });
  }
  configuracoes.unshift({ rotulo: "Configurações", href: `${base}/configuracoes`, icone: Settings });
  if (equipe) configuracoes.push({ rotulo: "Cadastro da empresa", href: `/escritorio/empresas/${empresa.id}`, icone: Building2 });

  // Seções do menu lateral: a gestão do dia a dia, a contabilidade com o escritório e as pessoas
  const G = "Gestão";
  const C = "Contabilidade";
  const P = "Pessoas e atendimento";
  const grupos: GrupoMenu[] = [
    {
      id: "inicio",
      rotulo: "Início",
      icone: Home,
      plano: true,
      itens: [
        { rotulo: "Início", href: base, icone: Home, exato: true },
        { rotulo: "Minha empresa", href: `${base}/minha-empresa`, icone: Building2 },
      ],
    },
    { id: "financeiro", rotulo: "Financeiro", icone: Wallet, secao: G, itens: financeiro },
    { id: "hotel", rotulo: "Hotel", icone: BedDouble, secao: G, itens: hospedagem },
    { id: "veterinaria", rotulo: "Clínica", icone: PawPrint, secao: G, itens: veterinaria },
    { id: "fisioterapia", rotulo: "Clínica", icone: Activity, secao: G, itens: fisioterapia },
    { id: "advocacia", rotulo: "Advocacia", icone: Scale, secao: G, itens: advocacia },
    { id: "loja", rotulo: hotel ? "Restaurante e bar" : clinica ? "Pet shop e farmácia" : "Vendas", icone: hotel ? UtensilsCrossed : clinica ? Store : ShoppingCart, secao: G, itens: loja },
    { id: "estoque", rotulo: "Estoque e compras", icone: Boxes, secao: G, itens: estoque },
    { id: "os", rotulo: "Ordens de serviço", icone: SquareKanban, secao: G, itens: servicosOs },
    { id: "notas", rotulo: transporte ? "Notas e transporte" : "Notas fiscais", icone: transporte ? Truck : ReceiptText, secao: G, itens: notas },
    { id: "documentos", rotulo: "Documentos", icone: FolderOpen, secao: C, itens: documentos },
    { id: "pagamentos", rotulo: "Pagamentos e prazos", icone: CalendarDays, secao: C, itens: pagamentos },
    { id: "impostos", rotulo: "Impostos e relatórios", icone: Calculator, secao: C, itens: impostos },
    { id: "equipe", rotulo: "Gestão de pessoas", icone: Users, secao: P, itens: equipeEmpresa },
    { id: "falar", rotulo: "Atendimento", icone: MessagesSquare, secao: P, itens: falar },
    { id: "configuracoes", rotulo: "Configurações", icone: Settings, itens: configuracoes },
  ];
  // Ferramentas desligadas pelo escritório saem do menu (as permissões delas já não valem)
  const desligadas = empresa.desligadas ?? [];
  return grupos
    .map((g) => (desligadas.length ? { ...g, itens: g.itens.filter((i) => !i.href.startsWith(base) || !ferramentaDaRota(i.href.slice(base.length), desligadas)) } : g))
    .filter((g) => g.itens.length > 0);
}

/** Todos os itens, na ordem dos grupos. */
export function menuEscritorio(admin: boolean, honorarios = false): ItemMenu[] {
  return gruposEscritorio(admin, honorarios).flatMap((g) => g.itens);
}

export function menuEmpresa(empresa: EmpresaMenu, equipe: boolean): ItemMenu[] {
  return gruposEmpresa(empresa, equipe).flatMap((g) => g.itens);
}

/** Grupo da página atual (o item mais específico vence: /loja/carregamentos não é /loja). */
export function grupoAtivo(caminho: string, grupos: GrupoMenu[]): GrupoMenu | null {
  let melhor: { grupo: GrupoMenu; tamanho: number } | null = null;
  for (const g of grupos) {
    for (const i of g.itens) {
      if (itemAtivo(caminho, i) && (!melhor || i.href.length > melhor.tamanho)) melhor = { grupo: g, tamanho: i.href.length };
    }
  }
  return melhor?.grupo ?? null;
}

export function itemAtivo(caminho: string, item: ItemMenu) {
  const dentro = (href: string) => caminho === href || caminho.startsWith(href + "/");
  if (item.tambem?.some(dentro)) return true;
  if (item.exato) return caminho === item.href;
  return dentro(item.href);
}
