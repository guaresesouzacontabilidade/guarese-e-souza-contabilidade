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

export interface VeiculoMdfe {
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

export interface EntradaMdfe extends DadosMdfe {
  ambiente: AmbienteMdfe;
  emitidoEm: Date;
  serie: number;
  numero: number;
  codigoNumerico: string;
}

/** Tipo de carga (Resolução ANTT 5.849/2019 e NT 2025.001) */
export const TIPOS_CARGA: { valor: string; rotulo: string }[] = [
  { valor: "01", rotulo: "Granel sólido (grãos, minério...)" },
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

/**
 * Sugestão de percurso: o caminho com menos estados (pelas divisas), sem o
 * DF quando há outro caminho do mesmo tamanho. O motorista confere: a rota
 * real pode passar por outros estados.
 */
export function sugerirPercurso(inicio: string, fim: string): string[] {
  if (inicio === fim || !DIVISAS[inicio] || !DIVISAS[fim]) return [];
  const anterior = new Map<string, string | null>([[inicio, null]]);
  let fila = [inicio];
  while (fila.length && !anterior.has(fim)) {
    const proxima: string[] = [];
    for (const uf of fila) {
      // DF por último: só entra no caminho se não houver outro do mesmo tamanho
      const vizinhos = [...DIVISAS[uf]].sort((a, b) => (a === "DF" ? 1 : 0) - (b === "DF" ? 1 : 0));
      for (const v of vizinhos) {
        if (anterior.has(v)) continue;
        anterior.set(v, uf);
        proxima.push(v);
      }
    }
    fila = proxima;
  }
  if (!anterior.has(fim)) return [];
  const caminho: string[] = [];
  for (let uf = anterior.get(fim); uf && uf !== inicio; uf = anterior.get(uf)) caminho.unshift(uf);
  return caminho;
}
