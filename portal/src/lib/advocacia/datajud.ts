import "server-only";
import type { ClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import type { Job, ContextoTarefa } from "@/lib/jobs/executor";
import type { Json } from "@/lib/supabase/database.types";
import { decifrar } from "@/lib/notas-automaticas/cripto";
import { enderecoDataJud, lerRespostaDataJud, tribunalDataJud, type ResultadoConsulta } from "./datajud-regras";

/**
 * Consulta ao DataJud (API Pública do CNJ), feita só pelo servidor.
 *
 * - Vai ao CNJ apenas o número do processo (nada do cliente, das partes ou
 *   dos documentos). O CNJ devolve a capa e as movimentações públicas.
 * - A chave de acesso fica cifrada no banco (tabela que o navegador não lê) e
 *   só é aberta aqui. Sem ela, a consulta fica desconectada.
 * - Nenhuma inteligência artificial é usada: as movimentações são gravadas
 *   como vêm, só classificadas pelo nome (despacho, decisão, sentença...).
 */

/** Chave do DataJud, quando a consulta está ligada (lida só no servidor). */
export async function credencialDataJud(admin: ClienteAdmin = criarClienteAdmin()): Promise<string | null> {
  const [{ data: cfg }, { data: seg }] = await Promise.all([
    admin.from("escritorio_datajud").select("ativa").eq("id", 1).maybeSingle(),
    admin.from("escritorio_datajud_segredo").select("chave_cifrada").eq("id", 1).maybeSingle(),
  ]);
  if (!cfg?.ativa || !seg?.chave_cifrada) return null;
  return decifrar(seg.chave_cifrada);
}

/** Consulta um processo pelo número (20 dígitos). */
export async function consultarDataJud(numero: string, chave: string, buscar: typeof fetch = fetch): Promise<ResultadoConsulta> {
  const tribunal = tribunalDataJud(numero);
  if (!tribunal) return { situacao: "erro", erro: "Este tribunal não está na API pública do DataJud (ex.: STF)." };
  let r: Response;
  try {
    r = await buscar(enderecoDataJud(tribunal), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `APIKey ${chave}` },
      body: JSON.stringify({ size: 20, query: { match: { numeroProcesso: numero.replace(/\D/g, "") } } }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch {
    return { situacao: "erro", erro: "O DataJud não respondeu a tempo. Tente de novo mais tarde." };
  }
  if (r.status === 401 || r.status === 403) return { situacao: "erro", erro: "O DataJud recusou a chave de acesso. O escritório de contabilidade precisa atualizar a chave." };
  if (r.status === 429) return { situacao: "erro", erro: "Muitas consultas ao DataJud agora. Tente de novo em alguns minutos." };
  if (!r.ok) return { situacao: "erro", erro: `O DataJud está com problema (código ${r.status}). Tente de novo mais tarde.` };
  try {
    return lerRespostaDataJud(await r.json(), numero);
  } catch {
    return { situacao: "erro", erro: "Resposta do DataJud em formato inesperado." };
  }
}

/** Testa a chave numa consulta que não acha nada (o DataJud responde 200 quando a chave vale). */
export async function testarChaveDataJud(chave: string, buscar: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    const r = await buscar(enderecoDataJud("tjto"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `APIKey ${chave}` },
      body: JSON.stringify({ size: 0, query: { match: { numeroProcesso: "00000000000000000000" } } }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    if (r.ok) return { ok: true };
    if (r.status === 401 || r.status === 403) return { ok: false, erro: "O DataJud recusou a chave. Copie a chave pública inteira, como está na página do CNJ." };
    if (r.status === 429) return { ok: false, erro: "O DataJud está sobrecarregado agora (muitas consultas). Tente de novo em alguns minutos." };
    return { ok: false, erro: `O DataJud respondeu com o código ${r.status}. Tente de novo mais tarde.` };
  } catch {
    return { ok: false, erro: "O DataJud não respondeu a tempo. Tente de novo mais tarde." };
  }
}

/** Consulta o processo e grava o resultado (movimentações novas nos andamentos, sem repetir). */
export async function sincronizarProcesso(
  admin: ClienteAdmin,
  processo: { id: string; numero: string | null },
  chave: string,
  notificar: boolean,
  buscar: typeof fetch = fetch,
): Promise<{ situacao: ResultadoConsulta["situacao"]; novos: number; erro?: string }> {
  if (!processo.numero) return { situacao: "erro", novos: 0, erro: "Processo sem número." };
  const r = await consultarDataJud(processo.numero, chave, buscar);
  const dados = r.situacao === "ok" ? { situacao: "ok", capa: r.capa, movimentos: r.movimentos } : r.situacao === "erro" ? { situacao: "erro", erro: r.erro } : { situacao: "nao_encontrado" };
  const { data, error } = await admin.rpc("adv_datajud_registrar", { p_processo_id: processo.id, p_dados: dados as unknown as Json, p_notificar: notificar });
  if (error) throw new Error(error.message);
  return { situacao: r.situacao, novos: Number((data as { novos?: number } | null)?.novos ?? 0), ...(r.situacao === "erro" ? { erro: r.erro } : {}) };
}

/**
 * Conferência diária de um escritório (fila): os processos ativos com número,
 * os mais antigos primeiro; para no prazo da tarefa e continua no dia seguinte.
 * Movimentação nova avisa no sino o responsável e a equipe do processo.
 */
export async function executarDataJud(admin: ClienteAdmin, job: Job, contexto: ContextoTarefa) {
  const empresaId = (job.payload as { empresa_id?: string } | null)?.empresa_id ?? job.empresa_id;
  if (!empresaId) return { pulado: "sem empresa" };
  const chave = await credencialDataJud(admin);
  if (!chave) return { pulado: "desconectado" };
  const limite = new Date(Date.now() - 20 * 3600_000).toISOString();
  const { data: processos } = await admin
    .from("adv_processos")
    .select("id, numero, tribunal_consultado_em")
    .eq("empresa_id", empresaId)
    .eq("situacao", "ativo")
    .not("numero", "is", null)
    .or(`tribunal_consultado_em.is.null,tribunal_consultado_em.lt.${limite}`)
    .order("tribunal_consultado_em", { ascending: true, nullsFirst: true })
    .limit(200);
  let consultados = 0;
  let novos = 0;
  let erros = 0;
  let errosSeguidos = 0;
  let parada: string | undefined;
  for (const p of processos ?? []) {
    if (Date.now() > contexto.prazo - 25_000) break;
    const r = await sincronizarProcesso(admin, p, chave, true);
    consultados++;
    novos += r.novos;
    errosSeguidos = r.situacao === "erro" ? errosSeguidos + 1 : 0;
    if (r.situacao === "erro") erros++;
    // A chave recusada vale para todos; com o DataJud fora do ar ou sobrecarregado, tenta no dia seguinte
    if (r.erro?.includes("recusou a chave")) {
      parada = "chave recusada";
      break;
    }
    if (errosSeguidos >= 3) {
      parada = "DataJud instável";
      break;
    }
    await new Promise((ok) => setTimeout(ok, 300));
  }
  return { consultados, novos, erros, restantes: Math.max(0, (processos?.length ?? 0) - consultados), ...(parada ? { parada } : {}) };
}
