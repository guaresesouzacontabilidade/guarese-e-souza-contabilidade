import type { Column, Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";
import { siglasDosTurnos } from "@/components/escalas/codigos";
import { conferirEscala, type ResultadoConferencia } from "./conferencia";
import { duracaoTrabalho, formatarHoras } from "./horas";
import { MODELO_POR_CHAVE } from "./modelos";
import { DIAS_SEMANA, diasDoMes, isoData, ORDEM_SEMANA, type ConfigEscala, type Grade, type Historico, type Pessoa } from "./tipos";

/**
 * Impressão da escala em PDF (montagem do documento, sem rede):
 *  - "mes": a escala do mês numa folha deitada, com a legenda dos turnos,
 *    domingos e feriados em destaque, os totais de cada pessoa, a cobertura
 *    por turno e as linhas de assinatura;
 *  - "funcionarios": uma folha por pessoa, com o calendário do mês (turno e
 *    horário em cada dia), os totais e a linha de ciência;
 *  - "semana": quem trabalha em cada turno, dia a dia, uma página por semana
 *    (letra grande, para o quadro de avisos).
 */

export type TipoImpressao = "mes" | "funcionarios" | "semana";

export interface EntradaImpressao {
  nome: string;
  competencia: string;
  config: ConfigEscala;
  grade: Grade;
  historico?: Historico;
  empresa: { nome: string; documento: string; logo?: { dados: string } | null };
  /** Quando o arquivo foi gerado (ISO). */
  geradoEm: string;
}

/** Cores de impressão dos turnos (claras, para ler a sigla em preto e sair bem na impressora). */
const CORES = ["#d7efe0", "#fde6c0", "#dbe7fb", "#f3dcef", "#fbe0d8", "#e2f0c8", "#d6efee", "#ece2f7", "#f6efc4"];
const AUSENCIAS: Record<string, { sigla: string; nome: string; fundo: string }> = {
  F: { sigla: "F", nome: "Folga", fundo: "#ececec" },
  FE: { sigla: "FÉ", nome: "Férias", fundo: "#e0ebfa" },
  AF: { sigla: "AF", nome: "Afastamento", fundo: "#fbe3c4" },
};
const BEGE = "#f7f5f0";
const DESTAQUE = "#e7e2d8";
const LINHA = "#cfc8bb";
const CINZA = "#555555";
const LARANJA = "#b45309";
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const INICIAL = ["D", "S", "T", "Q", "Q", "S", "S"];

const grade = { hLineColor: () => LINHA, vLineColor: () => LINHA, hLineWidth: () => 0.5, vLineWidth: () => 0.5 };
const dataBr = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

export function mesPorExtenso(competencia: string) {
  const [a, m] = competencia.split("-").map(Number);
  return `${MESES[m - 1]} de ${a}`;
}

/** Nome curto para o quadro da semana: primeiro nome e a inicial do último ("Ana S."); repetido, o nome inteiro. */
export function nomesCurtos(pessoas: Pick<Pessoa, "id" | "nome">[]) {
  const curto = (nome: string) => {
    const partes = nome.replace(/\([^)]*\)/g, " ").trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return nome.trim();
    return partes.length > 1 ? `${partes[0]} ${partes[partes.length - 1][0]}.` : partes[0];
  };
  const contagem = new Map<string, number>();
  for (const p of pessoas) contagem.set(curto(p.nome), (contagem.get(curto(p.nome)) ?? 0) + 1);
  return new Map(pessoas.map((p) => [p.id, (contagem.get(curto(p.nome)) ?? 0) > 1 ? p.nome.trim() : curto(p.nome)]));
}

/** Semanas do mês (segunda a domingo); dias de fora do mês ficam vazios. */
export function semanasDoMes(competencia: string): (Date | null)[][] {
  const dias = diasDoMes(competencia);
  const semanas: (Date | null)[][] = [];
  let semana: (Date | null)[] = Array((dias[0].getUTCDay() + 6) % 7).fill(null);
  for (const d of dias) {
    semana.push(d);
    if (semana.length === 7) {
      semanas.push(semana);
      semana = [];
    }
  }
  if (semana.length) semanas.push([...semana, ...Array(7 - semana.length).fill(null)]);
  return semanas;
}

/** Tudo o que as três impressões usam, calculado uma vez. */
function preparar(e: EntradaImpressao) {
  const dias = diasDoMes(e.competencia);
  const conferencia: ResultadoConferencia = conferirEscala(e.config, e.competencia, e.grade, e.historico ?? {});
  const siglas = siglasDosTurnos(e.config.turnos);
  const feriados = new Map(e.config.feriados.map((f) => [f.data, f.nome]));
  const turno = (id: string | undefined) => e.config.turnos.find((t) => t.id === id);
  const fundo = (c: string | undefined) => {
    if (!c) return "#ffffff";
    if (AUSENCIAS[c]) return AUSENCIAS[c].fundo;
    const i = e.config.turnos.findIndex((t) => t.id === c);
    return i < 0 ? "#ffffff" : CORES[i % CORES.length];
  };
  const sigla = (c: string | undefined) => (!c ? "" : (AUSENCIAS[c]?.sigla ?? siglas.get(c) ?? c));
  const destaque = (d: Date) => d.getUTCDay() === 0 || feriados.has(isoData(d));
  const resumo = new Map(conferencia.resumo.map((r) => [r.pessoaId, r]));
  return { dias, conferencia, feriados, turno, fundo, sigla, destaque, resumo, mes: mesPorExtenso(e.competencia) };
}

type Preparo = ReturnType<typeof preparar>;

function cabecalho(e: EntradaImpressao, titulo: string, sub: string, novaPagina = false): Content {
  const empresa: Content = {
    stack: [
      { text: e.empresa.nome, bold: true, fontSize: 11 },
      { text: e.empresa.documento, fontSize: 8, color: CINZA },
    ],
  };
  return {
    columns: [
      ...(e.empresa.logo ? [{ image: e.empresa.logo.dados, fit: [70, 34] as [number, number], width: 78 }] : []),
      { width: "*", ...empresa },
      {
        width: "auto",
        alignment: "right",
        stack: [
          { text: titulo, bold: true, fontSize: 13, color: "#14532d" },
          { text: sub, fontSize: 9, color: "#444444" },
        ],
      },
    ],
    columnGap: 8,
    margin: [0, 0, 0, 8],
    ...(novaPagina ? { pageBreak: "before" as const } : {}),
  };
}

function legenda(e: EntradaImpressao, p: Preparo): Content {
  return {
    text: [
      ...e.config.turnos.flatMap((t) => [
        { text: ` ${p.sigla(t.id)} `, bold: true, background: p.fundo(t.id) },
        { text: ` ${t.nome}: `, bold: true },
        `${t.inicio} às ${t.fim} (${t.intervaloMin ? `intervalo ${formatarHoras(t.intervaloMin)}` : "sem intervalo"}) · ${formatarHoras(duracaoTrabalho(t))} de trabalho      `,
      ]),
      ...Object.values(AUSENCIAS).flatMap((a) => [{ text: ` ${a.sigla} `, bold: true, background: a.fundo }, ` ${a.nome}      `]),
    ],
    fontSize: 8.5,
    lineHeight: 1.4,
    margin: [0, 0, 0, 8],
  };
}

function assinatura(rotulo: string, largura: number): Column {
  return {
    width: largura + 10,
    stack: [
      { text: " ", fontSize: 16 },
      { canvas: [{ type: "line", x1: 0, y1: 0, x2: largura, y2: 0, lineWidth: 0.6 }] },
      { text: rotulo, fontSize: 7.5, color: "#444444", margin: [0, 2, 0, 0] },
    ],
  };
}

function rodape(e: EntradaImpressao) {
  const d = new Date(e.geradoEm);
  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(d).replace(",", " às");
  return (atual: number, total: number): Content => ({ text: `Gerado pelo portal em ${quando} · página ${atual} de ${total}`, fontSize: 7, color: "#777777", alignment: "center", margin: [0, 8, 0, 0] });
}

function documento(e: EntradaImpressao, orientacao: "landscape" | "portrait", conteudo: Content[]): TDocumentDefinitions {
  return {
    pageSize: "A4",
    pageOrientation: orientacao,
    pageMargins: [24, 24, 24, 30],
    info: { title: `${e.nome} — ${mesPorExtenso(e.competencia)}`, author: e.empresa.nome },
    defaultStyle: { font: "Roboto", fontSize: 9, color: "#222222" },
    footer: rodape(e),
    content: conteudo,
  };
}

// ---------------------------------------------------------------- o mês

export function docEscalaMes(e: EntradaImpressao): TDocumentDefinitions {
  const p = preparar(e);
  const muitos = e.config.pessoas.length > 14;
  const folga = muitos ? 3 : 6;
  const cabDias: TableCell[] = p.dias.map((d) => {
    const fer = p.feriados.has(isoData(d));
    return {
      stack: [
        { text: String(d.getUTCDate()), bold: true, fontSize: 8 },
        { text: fer ? "FER" : INICIAL[d.getUTCDay()], fontSize: 6.5, color: fer ? LARANJA : CINZA },
      ],
      alignment: "center",
      fillColor: p.destaque(d) ? DESTAQUE : BEGE,
    };
  });
  const linhas: TableCell[][] = e.config.pessoas.map((pessoa) => {
    const r = p.resumo.get(pessoa.id);
    const cods = e.grade[pessoa.id] ?? [];
    const descricao = [pessoa.cargo, MODELO_POR_CHAVE[pessoa.modelo]?.nome ?? pessoa.modelo].filter(Boolean).join(" · ");
    return [
      { stack: [{ text: pessoa.nome, bold: true, fontSize: 9 }, { text: descricao, fontSize: 6.5, color: CINZA }], margin: [2, folga - 3, 0, 0] },
      ...p.dias.map((_, i): TableCell => {
        const s = p.sigla(cods[i]);
        return {
          text: s,
          alignment: "center",
          bold: cods[i] !== "F",
          fontSize: s.length > 2 ? 7 : 9,
          color: cods[i] === "F" ? "#777777" : "#111111",
          fillColor: p.fundo(cods[i]),
          margin: [0, folga, 0, folga],
        };
      }),
      { text: String(r?.diasTrabalhados ?? 0), alignment: "center", fontSize: 9, margin: [0, folga, 0, 0] },
      { text: String(r?.folgas ?? 0), alignment: "center", fontSize: 9, margin: [0, folga, 0, 0] },
      { text: formatarHoras(r?.minutosMes ?? 0), alignment: "center", bold: true, fontSize: 9, margin: [0, folga, 0, 0] },
    ];
  });
  const cobertura: TableCell[][] = e.config.cobertura.map((k) => [
    { text: `${p.turno(k.turno)?.nome ?? k.turno}: escalados / mínimo`, fontSize: 6.5, color: CINZA, margin: [2, 0, 0, 0] },
    ...p.dias.map((_, i): TableCell => {
      const c = p.conferencia.cobertura.find((x) => x.turno === k.turno && x.dia === i + 1);
      const falta = Boolean(c && c.escalados < c.minimo);
      return { text: c && c.minimo ? `${c.escalados}/${c.minimo}` : "", alignment: "center", fontSize: 6, color: falta ? "#b91c1c" : CINZA, bold: falta };
    }),
    { text: "", colSpan: 3 },
    {},
    {},
  ]);
  const feriadosTexto = e.config.feriados.length ? e.config.feriados.map((f) => `${f.data.slice(8, 10)}/${f.data.slice(5, 7)} ${f.nome}`).join(" · ") : "nenhum";
  const resultado = p.conferencia.erros || p.conferencia.alertas ? `${p.conferencia.erros} erro(s) e ${p.conferencia.alertas} alerta(s) — veja os detalhes no portal` : "nenhum problema encontrado";
  return documento(e, "landscape", [
    cabecalho(e, `ESCALA DE TRABALHO — ${p.mes.toUpperCase()}`, e.nome),
    legenda(e, p),
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: ["*", ...p.dias.map(() => 16), 26, 26, 34],
        body: [
          [
            { text: "Funcionário", bold: true, fontSize: 8, fillColor: BEGE, margin: [2, 4, 0, 0] },
            ...cabDias,
            ...["Dias\ntrab.", "Folgas", "Horas\nno mês"].map((t): TableCell => ({ text: t, bold: true, fontSize: 6.5, alignment: "center", fillColor: BEGE })),
          ],
          ...linhas,
          ...cobertura,
        ],
      },
      layout: { ...grade, paddingLeft: () => 1, paddingRight: () => 1 },
    },
    {
      columns: [
        {
          width: "*",
          stack: [
            { text: `Feriados do mês: ${feriadosTexto}. Colunas em destaque: domingos e feriados.`, fontSize: 7.5, color: "#444444" },
            { text: `Conferência das regras da CLT feita pelo portal: ${resultado}.`, fontSize: 7.5, color: "#444444", margin: [0, 2, 0, 0] },
          ],
        },
        assinatura("Responsável pela empresa", 180),
        assinatura("Afixada em ___/___/______", 100),
      ],
      columnGap: 12,
      margin: [0, 10, 0, 0],
      unbreakable: true,
    },
  ]);
}

// ------------------------------------------------- folha de cada funcionário

function folhaFuncionario(e: EntradaImpressao, p: Preparo, pessoa: Pessoa, primeira: boolean): Content[] {
  const cods = e.grade[pessoa.id] ?? [];
  const r = p.resumo.get(pessoa.id);
  const semanas = semanasDoMes(e.competencia);
  const celula = (d: Date | null): TableCell => {
    if (!d) return { text: "", fillColor: "#fafafa" };
    const c = cods[d.getUTCDate() - 1];
    const fer = p.feriados.get(isoData(d));
    const t = p.turno(c);
    return {
      stack: [
        { text: String(d.getUTCDate()), bold: true, fontSize: 10, color: d.getUTCDay() === 0 || fer ? LARANJA : "#222222" },
        t
          ? { stack: [{ text: t.nome, bold: true, fontSize: 9, margin: [0, 5, 0, 0] }, { text: `${t.inicio} às ${t.fim}`, fontSize: 9 }] }
          : { text: (AUSENCIAS[c ?? ""]?.nome ?? "").toUpperCase(), bold: true, fontSize: 9, color: "#666666", margin: [0, 9, 0, 0] },
        fer ? { text: fer, fontSize: 7, color: LARANJA, margin: [0, 2, 0, 0] } : { text: "" },
      ],
      fillColor: p.fundo(c),
      margin: [3, 2, 3, 2],
    };
  };
  const dado = (rotulo: string, valor: string, tamanho = 10): TableCell => ({ stack: [{ text: rotulo, fontSize: 7.5, color: CINZA }, { text: valor, fontSize: tamanho, bold: tamanho > 10 }] });
  const mesNum = String(p.dias[0].getUTCMonth() + 1).padStart(2, "0");
  const horasSemana = (r?.semanas ?? []).map((s) => `${String(s.inicio).padStart(2, "0")} a ${String(s.fim).padStart(2, "0")}/${mesNum}: ${formatarHoras(s.minutos)}`).join("  ·  ");
  return [
    cabecalho(e, `ESCALA INDIVIDUAL — ${p.mes.toUpperCase()}`, e.nome, !primeira),
    {
      table: {
        widths: ["*", "auto", "auto", "auto"],
        body: [
          [
            dado("Funcionário(a)", pessoa.nome, 12),
            dado("Cargo", pessoa.cargo || "—"),
            dado("Escala", MODELO_POR_CHAVE[pessoa.modelo]?.nome ?? pessoa.modelo),
            dado("Jornada do contrato", `${String(pessoa.jornadaSemanal).replace(".", ",")}h por semana`),
          ],
        ],
      },
      layout: "noBorders",
      margin: [0, 0, 0, 10],
    },
    {
      table: {
        widths: Array(7).fill("*"),
        heights: (i: number) => (i === 0 ? 14 : semanas.length > 5 ? 54 : 62),
        dontBreakRows: true,
        body: [
          ORDEM_SEMANA.map((w): TableCell => ({ text: DIAS_SEMANA[w], bold: true, fontSize: 8.5, alignment: "center", fillColor: w === 0 ? DESTAQUE : BEGE })),
          ...semanas.map((s) => s.map(celula)),
        ],
      },
      layout: { ...grade, hLineWidth: () => 0.6, vLineWidth: () => 0.6 },
    },
    {
      table: {
        widths: ["*", "*", "*", "*"],
        body: [
          [
            dado("Dias de trabalho", String(r?.diasTrabalhados ?? 0), 13),
            dado("Folgas", String(r?.folgas ?? 0), 13),
            dado("Domingos de folga", String(r?.domingosFolga ?? 0), 13),
            dado("Horas no mês", formatarHoras(r?.minutosMes ?? 0), 13),
          ],
        ],
      },
      layout: { ...grade, hLineWidth: () => 0.6, vLineWidth: () => 0.6, paddingTop: () => 4, paddingBottom: () => 4, paddingLeft: () => 6 },
      margin: [0, 10, 0, 0],
    },
    horasSemana ? { text: `Horas por semana: ${horasSemana}`, fontSize: 8, color: "#444444", margin: [0, 6, 0, 0] } : { text: "" },
    {
      text: e.config.turnos
        .filter((t) => cods.includes(t.id))
        .map((t) => `${t.nome}: ${t.inicio} às ${t.fim}, ${t.intervaloMin ? `intervalo de ${formatarHoras(t.intervaloMin)}` : "sem intervalo"}`)
        .join("  ·  "),
      fontSize: 8,
      color: "#444444",
      margin: [0, 4, 0, 0],
    },
    {
      unbreakable: true,
      stack: [
        { text: "Recebi a minha escala de trabalho deste mês.", fontSize: 9, margin: [0, 22, 0, 0] },
        { columns: [assinatura("Assinatura do(a) funcionário(a)", 250), assinatura("Data", 140)], columnGap: 20 },
      ],
    },
  ];
}

export function docFolhasFuncionarios(e: EntradaImpressao, pessoaId?: string): TDocumentDefinitions {
  const p = preparar(e);
  const pessoas = e.config.pessoas.filter((x) => !pessoaId || x.id === pessoaId);
  return documento(
    e,
    "portrait",
    pessoas.flatMap((pessoa, i) => folhaFuncionario(e, p, pessoa, i === 0)),
  );
}

// ------------------------------------------------------- quadro da semana

/** Quem está em cada turno (e de folga) num dia do mês (índice a partir de 0). */
export function quemNoDia(e: Pick<EntradaImpressao, "config" | "grade">, indiceDia: number) {
  const curtos = nomesCurtos(e.config.pessoas);
  const porTurno = new Map<string, string[]>();
  const folga: string[] = [];
  for (const pessoa of e.config.pessoas) {
    const c = (e.grade[pessoa.id] ?? [])[indiceDia];
    if (!c) continue;
    const nome = curtos.get(pessoa.id) ?? pessoa.nome;
    if (AUSENCIAS[c]) folga.push(nome);
    else porTurno.set(c, [...(porTurno.get(c) ?? []), nome]);
  }
  return { porTurno, folga };
}

export function docQuadroSemana(e: EntradaImpressao): TDocumentDefinitions {
  const p = preparar(e);
  const semanas = semanasDoMes(e.competencia);
  const conteudo: Content[] = semanas.flatMap((semana, n) => {
    const validos = semana.filter((d): d is Date => d !== null);
    const quem = new Map(validos.map((d) => [d.getUTCDate(), quemNoDia(e, d.getUTCDate() - 1)]));

    const coluna = (d: Date | null, texto: (q: ReturnType<typeof quemNoDia>) => string[], cor = "#222222"): TableCell =>
      d ? { text: texto(quem.get(d.getUTCDate())!).join("\n") || "—", fontSize: 12, alignment: "center", color: cor, lineHeight: 1.25, margin: [0, 4, 0, 4] } : { text: "", fillColor: "#fafafa" };
    return [
      cabecalho(e, `QUEM TRABALHA NA SEMANA — ${dataBr(validos[0])} a ${dataBr(validos[validos.length - 1])}`, `${e.nome} · ${p.mes}`, n > 0),
      {
        table: {
          widths: [120, ...semana.map(() => "*")],
          dontBreakRows: true,
          body: [
            [
              { text: "", fillColor: BEGE },
              ...semana.map((d, i): TableCell => {
                const w = ORDEM_SEMANA[i];
                const fer = d ? p.feriados.get(isoData(d)) : undefined;
                return {
                  stack: [
                    { text: DIAS_SEMANA[w], bold: true, fontSize: 10 },
                    { text: d ? (fer ? `${dataBr(d)} · ${fer}` : dataBr(d)) : "", fontSize: 8.5, color: fer ? LARANJA : CINZA },
                  ],
                  alignment: "center",
                  fillColor: w === 0 || fer ? DESTAQUE : BEGE,
                };
              }),
            ],
            ...e.config.turnos.map((t): TableCell[] => [
              { stack: [{ text: t.nome, bold: true, fontSize: 13 }, { text: `${t.inicio} às ${t.fim}`, fontSize: 10, color: "#444444" }], fillColor: p.fundo(t.id) },
              ...semana.map((d) => coluna(d, (q) => q.porTurno.get(t.id) ?? [])),
            ]),
            [{ text: "De folga", bold: true, fontSize: 13, fillColor: AUSENCIAS.F.fundo }, ...semana.map((d) => coluna(d, (q) => q.folga, CINZA))],
          ],
        },
        layout: { ...grade, hLineWidth: () => 0.6, vLineWidth: () => 0.6, paddingTop: () => 5, paddingBottom: () => 5 },
      },
    ];
  });
  return documento(e, "landscape", conteudo);
}

export function docImpressao(tipo: TipoImpressao, e: EntradaImpressao, pessoaId?: string) {
  if (tipo === "funcionarios") return docFolhasFuncionarios(e, pessoaId);
  if (tipo === "semana") return docQuadroSemana(e);
  return docEscalaMes(e);
}
