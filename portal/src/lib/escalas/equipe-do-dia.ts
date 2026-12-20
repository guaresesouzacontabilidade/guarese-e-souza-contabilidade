import { configSchema, ehTurno, gradeSchema } from "./tipos";

/**
 * Quem trabalha em cada horário de um dia, a partir das escalas do mês
 * (a grade guarda o código de cada dia: T1..T9 turno, F folga, FE férias,
 * AF afastado). O turno que passa da meia-noite aparece até o fim do dia e
 * continua na madrugada do dia seguinte.
 */
export interface PessoaNoDia {
  id: string;
  nome: string;
  cargo: string | null;
  escala: string;
  rascunho: boolean;
  turno: string;
  /** Minutos desde 00:00 do dia (fim pode passar de 1440 quando vira a noite) */
  inicio: number;
  fim: number;
  /** Veio do turno da noite anterior */
  desdeOntem: boolean;
}

export interface EquipeDoDia {
  trabalham: PessoaNoDia[];
  folga: string[];
  ferias: string[];
  afastados: string[];
  /** Pessoas trabalhando em cada hora do dia (0 a 23) */
  porHora: number[];
}

interface EscalaEntrada {
  nome: string;
  competencia: string;
  status: string;
  config: unknown;
  grade: unknown;
}

const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

export function equipeDoDia(escalas: EscalaEntrada[], dia: string): EquipeDoDia {
  const mes = dia.slice(0, 7);
  const n = Number(dia.slice(8, 10));
  const r: EquipeDoDia = { trabalham: [], folga: [], ferias: [], afastados: [], porHora: Array(24).fill(0) };
  const vistos = new Set<string>();

  for (const e of escalas) {
    if (e.competencia.slice(0, 7) !== mes) continue;
    const c = configSchema.safeParse(e.config);
    const g = gradeSchema.safeParse(e.grade);
    if (!c.success || !g.success) continue;
    const turnos = new Map(c.data.turnos.map((t) => [t.id, t]));
    for (const p of c.data.pessoas) {
      const dias = g.data[p.id];
      if (!dias) continue;
      const chave = `${p.id}`;
      // Madrugada: turno de ontem que virou a noite
      const ontem = n > 1 ? dias[n - 2] : undefined;
      if (ehTurno(ontem)) {
        const t = turnos.get(ontem);
        if (t && minutos(t.fim) <= minutos(t.inicio) && minutos(t.fim) > 0) {
          r.trabalham.push({ id: `${chave}-ontem`, nome: p.nome, cargo: p.cargo, escala: e.nome, rascunho: e.status !== "publicada", turno: t.nome, inicio: 0, fim: minutos(t.fim), desdeOntem: true });
        }
      }
      const codigo = dias[n - 1];
      if (vistos.has(chave)) continue;
      if (ehTurno(codigo)) {
        const t = turnos.get(codigo);
        if (!t) continue;
        vistos.add(chave);
        const ini = minutos(t.inicio);
        let fim = minutos(t.fim);
        if (fim <= ini) fim += 1440;
        r.trabalham.push({ id: chave, nome: p.nome, cargo: p.cargo, escala: e.nome, rascunho: e.status !== "publicada", turno: t.nome, inicio: ini, fim, desdeOntem: false });
      } else if (codigo === "F") {
        vistos.add(chave);
        r.folga.push(p.nome);
      } else if (codigo === "FE") {
        vistos.add(chave);
        r.ferias.push(p.nome);
      } else if (codigo === "AF") {
        vistos.add(chave);
        r.afastados.push(p.nome);
      }
    }
  }

  r.trabalham.sort((a, b) => a.inicio - b.inicio || a.nome.localeCompare(b.nome, "pt-BR"));
  for (let h = 0; h < 24; h++) {
    const de = h * 60;
    const ate = de + 60;
    r.porHora[h] = new Set(r.trabalham.filter((p) => p.inicio < ate && Math.min(p.fim, 1440) > de).map((p) => p.id.replace(/-ontem$/, ""))).size;
  }
  return r;
}

/** Quem está trabalhando num minuto do dia */
export function trabalhandoAgora(equipe: EquipeDoDia, minuto: number) {
  return equipe.trabalham.filter((p) => p.inicio <= minuto && minuto < Math.min(p.fim, 1440));
}

export function textoHora(min: number) {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
