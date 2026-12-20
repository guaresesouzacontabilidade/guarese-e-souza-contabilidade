/** Alertas que cada pessoa escolhe receber (o servidor confere o acesso de novo antes de avisar). */
export const TIPOS_ALERTA = [
  {
    tipo: "guia_vencendo",
    rotulo: "Guia de imposto vencendo",
    descricao: "Guia publicada pelo escritório e ainda sem pagamento informado.",
    parametro: "dias",
    rotuloParametro: "Avisar quantos dias antes",
    padrao: 3,
    permissao: "documentos.ver",
  },
  {
    tipo: "conta_pagar",
    rotulo: "Conta a pagar vencendo",
    descricao: "Contas a pagar em aberto no financeiro.",
    parametro: "dias",
    rotuloParametro: "Avisar quantos dias antes",
    padrao: 1,
    permissao: "financeiro.ver",
  },
  {
    tipo: "conta_receber_atrasada",
    rotulo: "Cliente não pagou",
    descricao: "Conta a receber que passou do vencimento e continua em aberto.",
    parametro: "dias",
    rotuloParametro: "Avisar quantos dias depois do vencimento",
    padrao: 1,
    permissao: "financeiro.ver",
  },
  {
    tipo: "saldo_baixo",
    rotulo: "Saldo baixo",
    descricao: "Saldo disponível em caixa e bancos abaixo do valor escolhido. Lembra de novo a cada 7 dias enquanto continuar abaixo.",
    parametro: "valor",
    rotuloParametro: "Avisar quando ficar abaixo de (R$)",
    padrao: 1000,
    permissao: "financeiro.ver",
  },
  {
    tipo: "documento_pendente",
    rotulo: "Documento com prazo chegando",
    descricao: "Documento pedido pelo escritório (pendências do mês) que ainda não foi enviado.",
    parametro: "dias",
    rotuloParametro: "Avisar quantos dias antes do prazo",
    padrao: 2,
    permissao: "documentos.ver",
  },
] as const;

export type TipoAlerta = (typeof TIPOS_ALERTA)[number]["tipo"];

export function lerTipoAlerta(v: unknown): TipoAlerta | null {
  return typeof v === "string" && TIPOS_ALERTA.some((t) => t.tipo === v) ? (v as TipoAlerta) : null;
}
