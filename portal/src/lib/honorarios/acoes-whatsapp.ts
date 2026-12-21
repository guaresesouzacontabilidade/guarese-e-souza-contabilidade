"use server";

import { revalidatePath } from "next/cache";
import { falha, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";
import { hojeISO } from "@/lib/competencia";
import { exigirHonorarios } from "./acesso";
import { valorParaPagar } from "./montar";
import { numeroWhatsapp } from "./whatsapp-manual";

/**
 * Registra que a equipe abriu o WhatsApp com a cobrança (quem, quando, número,
 * etapa e valor do dia), para ela sair da lista do dia. O número e o valor são
 * conferidos de novo aqui, no servidor.
 */
export async function registrarWhatsappCobranca(id: string, etapa: "emissao" | "lembrete" | "avulso", dias: number | null): Promise<ResultadoAcao> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return falha("Cobrança inválida.");
  if (!["emissao", "lembrete", "avulso"].includes(etapa)) return falha("Etapa inválida.");
  if (etapa === "lembrete" && (!Number.isInteger(dias) || Math.abs(dias ?? 0) > 180)) return falha("Etapa inválida.");
  const s = await exigirHonorarios();
  const { data: c } = await s.supabase.from("honorarios_cobrancas").select("*, ficha:honorarios_fichas(contato_whatsapp)").eq("id", id).maybeSingle();
  if (!c) return falha("Cobrança não encontrada.");
  const ficha = (c as unknown as { ficha: { contato_whatsapp: string | null } | null }).ficha;
  const numero = numeroWhatsapp(c.contato_whatsapp, ficha?.contato_whatsapp);
  if (!numero) return falha("Cadastre o WhatsApp do cliente na ficha antes de mandar.");
  const { error } = await s.supabase.rpc("honorarios_whatsapp_registrar", {
    p_cobranca_id: id,
    p_etapa: etapa,
    p_dias: (etapa === "lembrete" ? dias : null) as number,
    p_numero: numero,
    p_valor: Number(valorParaPagar(c, hojeISO()).valor),
  });
  if (error) return falha(mensagemErro(error));
  revalidatePath("/escritorio/honorarios", "layout");
  return sucesso("Envio anotado. Confira se apertou Enviar no WhatsApp.");
}
