/** Textos do MDF-e nas telas. */

type Tom = "neutro" | "info" | "sucesso" | "alerta" | "perigo";

export type SituacaoMdfe =
  | "na_fila"
  | "enviando"
  | "aguardando"
  | "autorizada"
  | "rejeitada"
  | "falha"
  | "encerrando"
  | "encerrada"
  | "cancelando"
  | "cancelada"
  | "descartada";

export const SITUACAO_MDFE: Record<SituacaoMdfe, { rotulo: string; tom: Tom; ajuda: string }> = {
  na_fila: { rotulo: "Emitindo", tom: "info", ajuda: "O MDF-e está sendo enviado à SEFAZ." },
  enviando: { rotulo: "Emitindo", tom: "info", ajuda: "O MDF-e está sendo enviado à SEFAZ." },
  aguardando: { rotulo: "Na SEFAZ", tom: "info", ajuda: "A SEFAZ recebeu o MDF-e e ainda está processando. O portal consulta de novo sozinho." },
  autorizada: {
    rotulo: "Em viagem",
    tom: "sucesso",
    ajuda: "MDF-e autorizado: o DAMDFE acompanha a carga. Quando a viagem terminar, encerre o MDF-e (sem encerrar, a SEFAZ bloqueia o próximo da mesma placa).",
  },
  rejeitada: { rotulo: "Rejeitado", tom: "perigo", ajuda: "A SEFAZ recusou o MDF-e. Veja o motivo, corrija e envie de novo (o número é o mesmo)." },
  falha: { rotulo: "Sem resposta", tom: "alerta", ajuda: "A SEFAZ não respondeu. O portal tenta de novo sozinho (consultando antes, para não emitir duas vezes)." },
  encerrando: { rotulo: "Encerrando", tom: "info", ajuda: "O encerramento está sendo enviado à SEFAZ." },
  encerrada: { rotulo: "Encerrado", tom: "neutro", ajuda: "Viagem concluída: o encerramento foi registrado na SEFAZ." },
  cancelando: { rotulo: "Cancelando", tom: "info", ajuda: "O pedido de cancelamento está sendo enviado à SEFAZ." },
  cancelada: { rotulo: "Cancelado", tom: "neutro", ajuda: "O cancelamento foi registrado na SEFAZ." },
  descartada: { rotulo: "Descartado", tom: "neutro", ajuda: "MDF-e rejeitado que não será corrigido." },
};

export const EM_ANDAMENTO_MDFE: SituacaoMdfe[] = ["na_fila", "enviando", "aguardando", "encerrando", "cancelando"];

export const AMBIENTE_MDFE = {
  homologacao: { rotulo: "Teste — homologação (sem valor fiscal)", ajuda: "Ambiente de testes da SEFAZ: o MDF-e não tem valor fiscal e só aceita CT-e de teste." },
  producao: { rotulo: "Produção (vale de verdade)", ajuda: "O MDF-e tem valor fiscal e acompanha a carga na estrada." },
} as const;

export const TIPO_EVENTO_MDFE_ROTULO: Record<string, string> = {
  encerramento: "Encerramento",
  cancelamento: "Cancelamento",
  inclusao_condutor: "Inclusão de motorista",
};

export const TIPOS_VEICULO: { valor: string; rotulo: string; tracao: boolean }[] = [
  { valor: "cavalo", rotulo: "Cavalo mecânico", tracao: true },
  { valor: "truck", rotulo: "Truck", tracao: true },
  { valor: "toco", rotulo: "Toco", tracao: true },
  { valor: "utilitario", rotulo: "Utilitário / VAN", tracao: true },
  { valor: "outro", rotulo: "Outro (com tração)", tracao: true },
  { valor: "carreta", rotulo: "Carreta / reboque", tracao: false },
];

export const UFS_BRASIL = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA",
  "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
] as const;
