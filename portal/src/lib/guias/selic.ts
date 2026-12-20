import "server-only";
import { URL_SELIC } from "@/lib/dar-mt/selic";

/**
 * SELIC acumulada de cada mês (série 4390 do Banco Central, dados abertos),
 * guardada pelo servidor por 6 horas. Só meses já encerrados entram: a série
 * também traz o mês corrente, ainda parcial, que nunca é usado no cálculo.
 * Nenhum dado da empresa vai na consulta (só o intervalo de datas).
 */
export async function selicDosMeses(meses: string[], hoje: string): Promise<Record<string, string>> {
  const fechados = [...new Set(meses)].filter((m) => m < hoje.slice(0, 7)).sort();
  if (!fechados.length) return {};
  const [ai, mi] = fechados[0].split("-");
  const [af, mf] = fechados[fechados.length - 1].split("-");
  try {
    const resp = await fetch(`${URL_SELIC}?formato=json&dataInicial=01/${mi}/${ai}&dataFinal=28/${mf}/${af}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
      next: { revalidate: 21_600 },
    });
    if (!resp.ok) return {};
    const lista = (await resp.json()) as { data?: string; valor?: string }[];
    const taxas: Record<string, string> = {};
    for (const item of Array.isArray(lista) ? lista : []) {
      const m = /^\d{2}\/(\d{2})\/(\d{4})$/.exec(item.data ?? "");
      const mes = m ? `${m[2]}-${m[1]}` : null;
      if (mes && fechados.includes(mes) && /^\d+(\.\d+)?$/.test(item.valor ?? "")) taxas[mes] = item.valor!;
    }
    return taxas;
  } catch {
    return {};
  }
}
