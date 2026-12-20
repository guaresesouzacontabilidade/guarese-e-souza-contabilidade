import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Building2,
  CalendarClock,
  ClipboardList,
  Contact,
  FileBarChart,
  FileCheck2,
  PackagePlus,
  ReceiptText,
  ShoppingCart,
  SquareKanban,
  Upload,
  Boxes,
  CalendarX2,
  MessagesSquare,
  Camera,
  UserPlus,
  UserMinus,
  FileText,
  type LucideIcon,
} from "lucide-react";
import type { EmpresaMenu, GrupoMenu } from "./navegacao";

export type GrupoAcao = "docs" | "fin" | "dp" | "esc";

export const GRUPOS_ACAO: [GrupoAcao, string][] = [
  ["docs", "Documentos e notas"],
  ["fin", "Financeiro e vendas"],
  ["dp", "Departamento pessoal"],
  ["esc", "Escritório"],
];

export interface AcaoContexto {
  rotulo: string;
  href: string;
  icone: LucideIcon;
  /** Palavras que também acham a ação na busca (Ctrl+K). */
  apelidos?: string;
  /** Grupo na folha do + do celular. */
  grupo?: GrupoAcao;
  /** Abre a câmera do aparelho e segue para a tela de envio com a foto. */
  camera?: boolean;
}

function existe(grupos: GrupoMenu[], href: string) {
  return grupos.some((g) => g.itens.some((i) => i.href === href));
}

/**
 * "+ Novo": o que se cria na tela em que a pessoa está. Só entra o que o menu
 * dela já mostra (ferramenta ligada e permissão), então a lista nunca oferece
 * algo que o servidor recusaria.
 */
export function acoesNovo(opcoes: { empresa: EmpresaMenu | null; grupos: GrupoMenu[]; equipe: boolean; admin: boolean }): AcaoContexto[] {
  const { empresa, grupos, admin } = opcoes;
  if (!empresa) {
    if (!opcoes.equipe) return [];
    return admin ? [{ rotulo: "Nova empresa", href: "/escritorio/empresas/nova", icone: Building2, apelidos: "cadastrar cliente cnpj" }] : [];
  }
  const base = `/e/${empresa.id}`;
  const pode = (p: string) => empresa.permissoes.includes(p as EmpresaMenu["permissoes"][number]);
  const solicitar = existe(grupos, `${base}/solicitacoes`);
  const nova = `${base}/solicitacoes/nova`;
  const lista: (AcaoContexto | false)[] = [
    existe(grupos, `${base}/notas-servico`) && pode("nfse.emitir") && { rotulo: "Emitir nota de serviço", href: `${base}/notas-servico/nova`, icone: ReceiptText, apelidos: "nfse nfs-e emitir nota", grupo: "docs" },
    existe(grupos, `${base}/notas-produto`) && pode("nfe.emitir") && { rotulo: "Emitir nota de produto", href: `${base}/notas-produto/nova`, icone: FileCheck2, apelidos: "nfe nf-e emitir nota danfe", grupo: "docs" },
    existe(grupos, `${base}/enviar`) && { rotulo: "Enviar documento", href: `${base}/enviar`, icone: Upload, apelidos: "upload arquivo comprovante nota", grupo: "docs" },
    existe(grupos, `${base}/enviar`) && { rotulo: "Fotografar documento", href: `${base}/enviar`, icone: Camera, apelidos: "foto câmera comprovante", grupo: "docs", camera: true },
    existe(grupos, `${base}/financeiro/receber`) && pode("financeiro.editar") && { rotulo: "Nova receita", href: `${base}/financeiro/receber/novo`, icone: ArrowDownToLine, apelidos: "registrar receita recebimento entrada", grupo: "fin" },
    existe(grupos, `${base}/financeiro/pagar`) && pode("financeiro.editar") && { rotulo: "Nova despesa", href: `${base}/financeiro/pagar/novo`, icone: ArrowUpFromLine, apelidos: "registrar despesa conta boleto saída", grupo: "fin" },
    existe(grupos, `${base}/loja/vender`) && { rotulo: "Nova venda", href: `${base}/loja/vender`, icone: ShoppingCart, apelidos: "vender pdv caixa realizar venda", grupo: "fin" },
    existe(grupos, `${base}/loja/clientes`) && { rotulo: "Novo cliente", href: `${base}/loja/clientes?novo=1`, icone: Contact, apelidos: "cadastrar cliente", grupo: "fin" },
    existe(grupos, `${base}/loja/produtos`) && pode("gestao.gerenciar") && { rotulo: "Novo produto", href: `${base}/loja/produtos?novo=1`, icone: PackagePlus, apelidos: "cadastrar produto mercadoria", grupo: "fin" },
    existe(grupos, `${base}/os`) && { rotulo: "Nova ordem de serviço", href: `${base}/os?nova=1`, icone: SquareKanban, apelidos: "os serviço", grupo: "fin" },
    solicitar && { rotulo: "Solicitar admissão", href: `${nova}?servico=admissao`, icone: UserPlus, apelidos: "contratar funcionário empregado", grupo: "dp" },
    solicitar && { rotulo: "Solicitar desligamento", href: `${nova}?servico=demissao`, icone: UserMinus, apelidos: "demitir rescisão funcionário", grupo: "dp" },
    existe(grupos, `${base}/rh/tarefas`) && pode("rh.gerenciar") && { rotulo: "Nova tarefa da equipe", href: `${base}/rh/tarefas/modelos`, icone: SquareKanban, apelidos: "tarefa funcionário", grupo: "dp" },
    solicitar && { rotulo: "Solicitar serviço ao escritório", href: nova, icone: ClipboardList, apelidos: "pedir pedido escritório solicitação", grupo: "esc" },
    solicitar && {
      rotulo: "Pedir segunda via de imposto",
      href: `${nova}?servico=outro&titulo=${encodeURIComponent("Segunda via de guia de imposto")}`,
      icone: FileText,
      apelidos: "guia vencida atualizar segunda via",
      grupo: "esc",
    },
    existe(grupos, `${base}/mensagens`) && { rotulo: "Falar com o contador", href: `${base}/mensagens`, icone: MessagesSquare, apelidos: "contador mensagem conversa chat", grupo: "esc" },
  ];
  return lista.filter((a): a is AcaoContexto => Boolean(a));
}

/**
 * Comandos da busca (Ctrl+K): consultas prontas que abrem a tela já com o
 * filtro certo. Também só aparecem quando a tela existe no menu da pessoa.
 */
export function comandosConsulta(opcoes: { empresa: EmpresaMenu | null; grupos: GrupoMenu[]; equipe: boolean }): AcaoContexto[] {
  const { empresa, grupos, equipe } = opcoes;
  const lista: (AcaoContexto | false)[] = [];
  if (empresa) {
    const base = `/e/${empresa.id}`;
    const f = `${base}/financeiro`;
    lista.push(
      existe(grupos, `${f}/pagar`) && { rotulo: "Consultar contas vencidas", href: `${f}/pagar?prazo=vencido&revisao=confirmado`, icone: CalendarX2, apelidos: "atrasadas vencidos pagar" },
      existe(grupos, `${f}/receber`) && { rotulo: "Consultar valores a receber", href: `${f}/receber`, icone: ArrowDownToLine, apelidos: "receber clientes devendo" },
      existe(grupos, `${f}/relatorios`) && { rotulo: "Abrir relatório financeiro", href: `${f}/relatorios`, icone: FileBarChart, apelidos: "dre fluxo relatório" },
      existe(grupos, `${base}/loja/produtos`) && { rotulo: "Consultar estoque", href: `${base}/loja/produtos`, icone: Boxes, apelidos: "produtos saldo estoque" },
      existe(grupos, `${base}/pendencias`) && { rotulo: "Ver documentos pendentes", href: `${base}/pendencias`, icone: ClipboardList, apelidos: "pendências enviar falta" },
    );
  } else if (equipe) {
    lista.push(
      { rotulo: "Consultar obrigações atrasadas", href: "/escritorio/obrigacoes/tarefas?filtro=atrasadas", icone: CalendarClock, apelidos: "obrigações vencidas atrasadas prazos" },
      { rotulo: "Conferir documentos recebidos", href: "/escritorio/documentos", icone: FileCheck2, apelidos: "documentos conferir fila" },
      { rotulo: "Ver solicitações abertas", href: "/escritorio/solicitacoes?situacao=abertas", icone: ClipboardList, apelidos: "pedidos clientes" },
      { rotulo: "Abrir relatórios da carteira", href: "/escritorio/relatorios", icone: FileBarChart, apelidos: "relatório financeiro carteira" },
    );
  }
  return lista.filter((a): a is AcaoContexto => Boolean(a));
}
