/**
 * Reconhece uma guia de imposto (DAS do Simples Nacional ou DARF) pelo texto do
 * PDF e lê o vencimento, o valor e o mês de referência. Usado quando o
 * escritório publica o arquivo: uma guia enviada como recibo vira guia e entra
 * na agenda do cliente com vencimento e valor.
 *
 * Só reconhece quando o PDF tem o título do documento E o "Pagar até": o recibo
 * de entrega do PGDAS-D e os extratos não têm essa combinação.
 */

export interface GuiaLida {
  tipo: "das" | "darf";
  /** AAAA-MM-DD */
  vencimento: string | null;
  valor: number | null;
  /** AAAA-MM-01 (mês de referência / período de apuração) */
  competencia: string | null;
}

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function dataISO(d: string, m: string, a: string): string | null {
  const dia = Number(d);
  const mes = Number(m);
  const ano = Number(a);
  if (ano < 2000 || ano > 2100 || mes < 1 || mes > 12 || dia < 1) return null;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  if (dia > ultimo) return null;
  return `${a}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

function valorBR(t: string): number | null {
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 1e10 ? Math.round(n * 100) / 100 : null;
}

export function lerGuiaDoTexto(texto: string | null | undefined): GuiaLida | null {
  if (!texto) return null;
  const t = semAcento(texto).replace(/\r/g, "");
  const tipo = /documento\s+de\s+arrecadacao\s+do\s+simples\s+nacional/i.test(t)
    ? "das"
    : /documento\s+de\s+arrecadacao\s+de\s+receitas\s+federais/i.test(t)
      ? "darf"
      : null;
  if (!tipo) return null;
  if (!/pagar\s+(este\s+documento\s+)?ate/i.test(t)) return null;

  // Vencimento: "Pagar até: 21/12/2026", "Pagar este documento até\n21/12/2026" ou "Data de Vencimento 21/12/2026"
  const dv =
    /pagar\s+(?:este\s+documento\s+)?ate\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})/i.exec(t) ?? /data\s+de\s+vencimento\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})/i.exec(t);
  const vencimento = dv ? dataISO(dv[1], dv[2], dv[3]) : null;

  // Valor: "Valor Total do Documento\n175,21" ou "Valor: 175,21"
  const vv = /valor\s+total\s+do\s+documento\s*:?\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(t) ?? /\bvalor\s*:\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(t);
  const valor = vv ? valorBR(vv[1]) : null;

  // Mês de referência: "novembro/2026" (DAS) ou "Período de Apuração 30/11/2026" (DARF)
  let competencia: string | null = null;
  const mn = new RegExp(`\\b(${MESES.join("|")})\\s*/\\s*(\\d{4})`, "i").exec(t);
  if (mn) competencia = `${mn[2]}-${String(MESES.indexOf(mn[1].toLowerCase()) + 1).padStart(2, "0")}-01`;
  if (!competencia) {
    const pa = /periodo\s+de\s+apuracao\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})/i.exec(t);
    if (pa && dataISO(pa[1], pa[2], pa[3])) competencia = `${pa[3]}-${pa[2]}-01`;
  }

  if (!vencimento && !valor) return null;
  return { tipo, vencimento, valor, competencia };
}

/** Nome do arquivo que o PGDAS-D dá ao DAS (ex.: PGDASD-DAS-12345678202611001.pdf). */
export function pareceDasPeloNome(nome: string): boolean {
  return /^pgdasd-das-\d+/i.test(nome.trim());
}
