/**
 * Tipos e tabelas do MDF-e (leiaute 3.00b) usados no servidor e nas telas.
 * Os dados (EntradaMdfe) são montados e conferidos pelo banco
 * (app.mdfe_montar_dados) a partir dos CT-e autorizados, do caminhão, das
 * carretas, dos motoristas e da configuração da empresa.
 */

export type AmbienteMdfe = "homologacao" | "producao";

export interface EnderecoMdfe {
  logradouro: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  codigoMunicipio: string;
  municipio: string;
  uf: string;
  cep: string | null;
  telefone?: string | null;
}

export interface PessoaMdfe {
  tipo: "cnpj" | "cpf" | string;
  documento: string;
  nome: string;
}

/** Dono do veículo quando não é da transportadora (grupo prop do MDF-e). */
export interface ProprietarioMdfe {
  tipo: "cnpj" | "cpf" | string;
  documento: string;
  nome: string;
  rntrc: string;
  ie: string | null;
  uf: string;
  /** 0 = TAC agregado; 1 = TAC independente; 2 = outros */
  tipoProp: string;
}

export const TIPOS_PROPRIETARIO = [
  { valor: "1", rotulo: "Autônomo independente (TAC)" },
  { valor: "0", rotulo: "Autônomo agregado (TAC)" },
  { valor: "2", rotulo: "Empresa ou cooperativa" },
];

export interface VeiculoMdfe {
  prop?: ProprietarioMdfe | null;
  placa: string;
  renavam: string | null;
  taraKg: number;
  capacidadeKg: number | null;
  capacidadeM3: number | null;
  tipoCarroceria: string;
  uf: string | null;
}

export interface DadosMdfe {
  emitente: PessoaMdfe & { fantasia: string | null; inscricaoEstadual: string; endereco: EnderecoMdfe };
  rntrc: string;
  ufInicio: string;
  ufFim: string;
  carregamento: { codigoMunicipio: string; municipio: string }[];
  percurso: string[];
  /** Início previsto da viagem, na hora local da UF de carregamento ("AAAA-MM-DDTHH:MM") */
  inicioViagem: string | null;
  descarga: { codigoMunicipio: string; municipio: string; ctes: string[] }[];
  contratantes: PessoaMdfe[];
  /** Pagamento do frete: obrigatório na carga lotação (um só CT-e) */
  pagamento: {
    responsavel: PessoaMdfe;
    valor: string;
    forma: "vista" | "prazo";
    vencimento: string | null;
    banco: { tipo: "pix"; pix: string } | { tipo: "banco"; banco: string; agencia: string } | { tipo: "ipef"; cnpj: string };
  } | null;
  /**
   * CIOT da viagem (Código Identificador da Operação de Transporte), com o CPF
   * ou CNPJ de quem o gerou. Obrigatório para a transportadora desde
   * 23/11/2026 (NT MDF-e 2026.001, rejeição 684). Ausente nos MDF-e antigos.
   */
  ciot?: CiotMdfe[];
  /** Vale-pedágio obrigatório (comprado pelo contratante do frete), quando houver. */
  valePedagio?: ValePedagioMdfe | null;
  veiculo: VeiculoMdfe & { tipoRodado: string };
  reboques: VeiculoMdfe[];
  condutores: { nome: string; cpf: string }[];
  seguro: { seguradora: { nome: string; cnpj: string }; apolice: string; averbacoes: string[] };
  produto: { tipoCarga: string; descricao: string; ncm: string | null; lotacao: { cepCarregamento: string; cepDescarga: string } | null };
  totais: { qtdCte: number; valorCarga: string; pesoKg: string };
  observacoes: string | null;
  responsavelTecnico: { cnpj: string; contato: string; email: string; telefone: string } | null;
  autorizadosXml: string[];
}

export interface CiotMdfe {
  codigo: string;
  tipo: "cpf" | "cnpj";
  documento: string;
}

export interface DispositivoValePedagio {
  /** CNPJ da fornecedora do vale-pedágio (ex.: empresa da TAG) */
  fornecedorCnpj: string;
  /** Quem pagou o vale-pedágio (em branco: o próprio emitente do MDF-e) */
  pagador: { tipo: "cpf" | "cnpj"; documento: string } | null;
  /** Identificador do vale-pedágio obrigatório (IDVPO), até 20 números */
  idvpo: string | null;
  valor: string;
  /** 01 = TAG; 04 = leitura de placa */
  tipo: "01" | "04" | null;
}

export interface ValePedagioMdfe {
  /** Categoria de combinação veicular (eixos) — obrigatória com o vale-pedágio (rejeição 731) */
  categoria: string;
  dispositivos: DispositivoValePedagio[];
}

/** Categoria de combinação veicular do vale-pedágio (leiaute MDF-e 3.00b). */
export const CATEGORIAS_VALE_PEDAGIO: { valor: string; rotulo: string }[] = [
  { valor: "02", rotulo: "Veículo comercial 2 eixos" },
  { valor: "04", rotulo: "Veículo comercial 3 eixos" },
  { valor: "06", rotulo: "Veículo comercial 4 eixos" },
  { valor: "07", rotulo: "Veículo comercial 5 eixos" },
  { valor: "08", rotulo: "Veículo comercial 6 eixos" },
  { valor: "10", rotulo: "Veículo comercial 7 eixos" },
  { valor: "11", rotulo: "Veículo comercial 8 eixos" },
  { valor: "12", rotulo: "Veículo comercial 9 eixos" },
  { valor: "13", rotulo: "Veículo comercial 10 eixos" },
  { valor: "14", rotulo: "Veículo comercial acima de 10 eixos" },
];

export const TIPOS_VALE_PEDAGIO: { valor: string; rotulo: string }[] = [
  { valor: "01", rotulo: "TAG" },
  { valor: "04", rotulo: "Leitura de placa" },
];

export interface EntradaMdfe extends DadosMdfe {
  ambiente: AmbienteMdfe;
  emitidoEm: Date;
  serie: number;
  numero: number;
  codigoNumerico: string;
}

/** Tipo de carga (Resolução ANTT 5.849/2019 e NT 2025.001) */
export const TIPOS_CARGA: { valor: string; rotulo: string }[] = [
  { valor: "01", rotulo: "Granel sólido" },
  { valor: "02", rotulo: "Granel líquido" },
  { valor: "03", rotulo: "Frigorificada" },
  { valor: "04", rotulo: "Conteinerizada" },
  { valor: "05", rotulo: "Carga geral" },
  { valor: "06", rotulo: "Neogranel" },
  { valor: "07", rotulo: "Perigosa (granel sólido)" },
  { valor: "08", rotulo: "Perigosa (granel líquido)" },
  { valor: "09", rotulo: "Perigosa (frigorificada)" },
  { valor: "10", rotulo: "Perigosa (conteinerizada)" },
  { valor: "11", rotulo: "Perigosa (carga geral)" },
  { valor: "12", rotulo: "Granel pressurizada" },
];

export const TIPOS_RODADO: { valor: string; rotulo: string }[] = [
  { valor: "01", rotulo: "Truck" },
  { valor: "02", rotulo: "Toco" },
  { valor: "03", rotulo: "Cavalo mecânico" },
  { valor: "04", rotulo: "VAN" },
  { valor: "05", rotulo: "Utilitário" },
  { valor: "06", rotulo: "Outros" },
];

export const TIPOS_CARROCERIA: { valor: string; rotulo: string }[] = [
  { valor: "00", rotulo: "Não aplicável (cavalo mecânico)" },
  { valor: "01", rotulo: "Aberta" },
  { valor: "02", rotulo: "Fechada / baú" },
  { valor: "03", rotulo: "Graneleira" },
  { valor: "04", rotulo: "Porta-contêiner" },
  { valor: "05", rotulo: "Sider" },
];

export const rotulo = (lista: { valor: string; rotulo: string }[], valor: string | null | undefined) =>
  lista.find((x) => x.valor === valor)?.rotulo ?? valor ?? "";

/** Divisas entre os estados (as mesmas do banco, app.uf_divisas): o percurso do MDF-e segue as divisas. */
export const DIVISAS: Record<string, string[]> = {
  AC: ["AM", "RO"],
  AL: ["BA", "PE", "SE"],
  AM: ["AC", "MT", "PA", "RO", "RR"],
  AP: ["PA"],
  BA: ["AL", "ES", "GO", "MG", "PE", "PI", "SE", "TO"],
  CE: ["PB", "PE", "PI", "RN"],
  DF: ["GO", "MG"],
  ES: ["BA", "MG", "RJ"],
  GO: ["BA", "DF", "MG", "MS", "MT", "TO"],
  MA: ["PA", "PI", "TO"],
  MG: ["BA", "DF", "ES", "GO", "MS", "RJ", "SP"],
  MS: ["GO", "MG", "MT", "PR", "SP"],
  MT: ["AM", "GO", "MS", "PA", "RO", "TO"],
  PA: ["AM", "AP", "MA", "MT", "RR", "TO"],
  PB: ["CE", "PE", "RN"],
  PE: ["AL", "BA", "CE", "PB", "PI"],
  PI: ["BA", "CE", "MA", "PE", "TO"],
  PR: ["MS", "SC", "SP"],
  RJ: ["ES", "MG", "SP"],
  RN: ["CE", "PB"],
  RO: ["AC", "AM", "MT"],
  RR: ["AM", "PA"],
  RS: ["SC"],
  SC: ["PR", "RS"],
  SE: ["AL", "BA"],
  SP: ["MG", "MS", "PR", "RJ"],
  TO: ["BA", "GO", "MA", "MT", "PA", "PI"],
};

/** Confere se o percurso (estados entre o carregamento e a descarga) segue as divisas, na ordem. */
export function percursoValido(inicio: string, fim: string, percurso: string[]): boolean {
  if (inicio === fim) return percurso.length === 0;
  let anterior = inicio;
  for (const uf of [...percurso, fim]) {
    if (!DIVISAS[anterior]?.includes(uf)) return false;
    anterior = uf;
  }
  return true;
}

/** Centro aproximado de cada estado (latitude, longitude), para escolher entre caminhos do mesmo tamanho. */
const CENTRO: Record<string, [number, number]> = {
  AC: [-9.0, -70.5], AL: [-9.6, -36.6], AM: [-4.0, -63.0], AP: [1.0, -52.0], BA: [-12.5, -41.7], CE: [-5.2, -39.5], DF: [-15.8, -47.9],
  ES: [-19.6, -40.5], GO: [-16.0, -49.6], MA: [-5.0, -45.3], MG: [-18.5, -44.5], MS: [-20.5, -54.8], MT: [-13.0, -56.0], PA: [-4.0, -52.5],
  PB: [-7.1, -36.7], PE: [-8.4, -37.9], PI: [-7.7, -42.7], PR: [-24.6, -51.6], RJ: [-22.3, -42.7], RN: [-5.8, -36.6], RO: [-10.9, -63.0],
  RR: [2.0, -61.4], RS: [-29.7, -53.2], SC: [-27.2, -50.5], SE: [-10.6, -37.4], SP: [-22.3, -48.6], TO: [-10.2, -48.3],
};
const distancia = (a: string, b: string) => Math.hypot(CENTRO[a][0] - CENTRO[b][0], CENTRO[a][1] - CENTRO[b][1]);

/**
 * Sugestão de percurso: entre os caminhos com menos estados (pelas divisas),
 * o mais curto no mapa (ex.: de TO para MG passa por GO, não pela BA). O
 * motorista confere: a rota real pode passar por outros estados.
 */
export function sugerirPercurso(inicio: string, fim: string): string[] {
  if (inicio === fim || !DIVISAS[inicio] || !DIVISAS[fim]) return [];
  // Distância (em estados) até o destino, de trás para a frente
  const passos = new Map<string, number>([[fim, 0]]);
  let fila = [fim];
  while (fila.length) {
    const proxima: string[] = [];
    for (const uf of fila) {
      for (const v of DIVISAS[uf]) {
        if (passos.has(v)) continue;
        passos.set(v, passos.get(uf)! + 1);
        proxima.push(v);
      }
    }
    fila = proxima;
  }
  if (!passos.has(inicio)) return [];
  // Todos os caminhos mínimos (poucos: o mapa é pequeno), escolhendo o mais curto no mapa
  let melhor: { caminho: string[]; custo: number } | null = null;
  const andar = (uf: string, caminho: string[], custo: number) => {
    if (uf === fim) {
      if (!melhor || custo < melhor.custo) melhor = { caminho: caminho.slice(1, -1), custo };
      return;
    }
    for (const v of DIVISAS[uf]) if (passos.get(v) === passos.get(uf)! - 1) andar(v, [...caminho, v], custo + distancia(uf, v));
  };
  andar(inicio, [inicio], 0);
  return (melhor as { caminho: string[] } | null)?.caminho ?? [];
}
