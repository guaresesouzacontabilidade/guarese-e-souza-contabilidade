import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { LinhaCobranca } from "./montar";
import type { FichaContato } from "./whatsapp-envio";
import { etapaDoDia, numeroWhatsapp, type EnvioWhatsappFeito, type EtapaWhatsapp } from "./whatsapp-manual";

const dataBrasil = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));

export interface ItemFilaWhatsapp {
  cobranca: LinhaCobranca;
  ficha: (FichaContato & { robo_pausado_ate: string | null }) | null;
  etapa: EtapaWhatsapp;
  numero: string | null;
}

/**
 * Cobranças em aberto com algo a mandar hoje pelo WhatsApp (cobrança nova ou
 * lembrete da régua). Respeita a pausa dos lembretes da cobrança e do cliente.
 */
export async function filaWhatsapp(supabase: SupabaseClient<Database>, hoje: string) {
  const [{ data: cobrancas }, { data: cfg }] = await Promise.all([
    supabase
      .from("honorarios_cobrancas")
      .select("*, ficha:honorarios_fichas(contato_nome, contato_whatsapp, robo_pausado_ate)")
      .eq("situacao", "aberta")
      .order("vencimento")
      .limit(1000),
    supabase.from("honorarios_config").select("regua, mensagens").eq("id", 1).single(),
  ]);
  const lista = cobrancas ?? [];
  const { data: envios } = lista.length
    ? await supabase.from("honorarios_whatsapp_envios").select("cobranca_id, etapa, dias, enviado_em").in("cobranca_id", lista.map((c) => c.id))
    : { data: [] };
  const feitos = new Map<string, EnvioWhatsappFeito[]>();
  for (const e of envios ?? []) {
    const l = feitos.get(e.cobranca_id) ?? [];
    l.push({ etapa: e.etapa, dias: e.dias, data: dataBrasil(e.enviado_em) });
    feitos.set(e.cobranca_id, l);
  }
  const itens: ItemFilaWhatsapp[] = [];
  for (const linha of lista) {
    const { ficha: f, ...c } = linha as typeof linha & { ficha: ItemFilaWhatsapp["ficha"] };
    if (!c.robo_ativo || (f?.robo_pausado_ate && f.robo_pausado_ate >= hoje)) continue;
    const etapa = etapaDoDia(c.vencimento, cfg?.regua ?? [], hoje, feitos.get(c.id) ?? []);
    if (!etapa) continue;
    itens.push({ cobranca: c as LinhaCobranca, ficha: f ?? null, etapa, numero: numeroWhatsapp(c.contato_whatsapp, f?.contato_whatsapp) });
  }
  return { itens, mensagens: cfg?.mensagens ?? null, enviadosPorCobranca: feitos };
}
