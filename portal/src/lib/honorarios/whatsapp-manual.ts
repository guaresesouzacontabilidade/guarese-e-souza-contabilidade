import { diasEntre, somarDias } from "@/lib/competencia";
import { preencher, textoDaMensagem, tipoDaMensagem, type TipoMensagem } from "./mensagens";

/**
 * Cobrança pelo WhatsApp do escritório, com um clique: o portal escolhe a
 * etapa do dia (cobrança nova ou lembrete da régua), monta a mensagem e o
 * link do WhatsApp (wa.me) para o número do cliente. Quem clica aperta
 * "Enviar" no próprio WhatsApp; o portal só registra que o envio foi aberto.
 */

export type EtapaWhatsapp = { etapa: "emissao" } | { etapa: "lembrete"; dias: number };

export interface EnvioWhatsappFeito {
  etapa: string;
  dias: number | null;
  /** Data do envio no fuso do Brasil (AAAA-MM-DD). */
  data: string;
}

/** Dias de tolerância para um lembrete que ficou para trás (fim de semana, feriado, folga). */
export const TOLERANCIA_DIAS = 4;

/**
 * Etapa a mandar hoje (ou nada): a primeira mensagem da cobrança, se ainda
 * não saiu pelo WhatsApp; depois, a etapa mais recente da régua que já
 * chegou (até 4 dias de atraso), se nada foi mandado desde aquela data.
 */
export function etapaDoDia(vencimento: string, regua: number[], hoje: string, feitos: EnvioWhatsappFeito[]): EtapaWhatsapp | null {
  if (!feitos.length) return { etapa: "emissao" };
  const primeiro = feitos.map((f) => f.data).sort()[0];
  const ultimo = feitos.map((f) => f.data).sort().at(-1)!;
  for (const d of [...new Set(regua)].sort((a, b) => b - a)) {
    const alvo = somarDias(vencimento, d);
    if (alvo > hoje || diasEntre(alvo, hoje) > TOLERANCIA_DIAS || alvo <= primeiro) continue;
    // A etapa mais recente que já chegou: se já houve envio desde aquela data, não há o que mandar
    return ultimo >= alvo ? null : { etapa: "lembrete", dias: d };
  }
  return null;
}

/** Texto conforme a situação real de hoje (antes, no dia ou depois do vencimento). */
export function tipoDoWhatsapp(etapa: "emissao" | "lembrete" | "avulso", vencimento: string, hoje: string): TipoMensagem {
  const atraso = diasEntre(vencimento, hoje);
  if (atraso > 0) return tipoDaMensagem("lembrete", atraso);
  if (atraso === 0) return "no_dia";
  return etapa === "emissao" ? "emissao" : "antes";
}

export function rotuloEtapa(e: EtapaWhatsapp | { etapa: "avulso" }, vencimento: string, hoje: string) {
  const atraso = diasEntre(vencimento, hoje);
  const situacao = atraso > 0 ? `vencida há ${atraso} dia(s)` : atraso === 0 ? "vence hoje" : `vence em ${-atraso} dia(s)`;
  if (e.etapa === "emissao") return `Cobrança nova · ${situacao}`;
  if (e.etapa === "lembrete") return `Lembrete · ${situacao}`;
  return `Mandar de novo · ${situacao}`;
}

export interface DadosMensagemWhatsapp {
  tipo: TipoMensagem;
  mensagensEditadas: unknown;
  variaveis: Record<string, string>;
  pix: string | null;
  link: string | null;
  escritorio: string;
  /** Telefone do escritório para dúvidas (opcional). */
  contato?: string | null;
}

/** Mensagem do WhatsApp: o mesmo texto do e-mail (editável), o Pix copia e cola numa linha só e o link. */
export function textoWhatsapp(d: DadosMensagemWhatsapp) {
  const corpo = preencher(textoDaMensagem(d.tipo, d.mensagensEditadas).texto, d.variaveis).trim();
  const partes = [corpo];
  if (d.pix) partes.push(`*Pix copia e cola:*\n${d.pix}`);
  else partes.push("Para o Pix, fale com o escritório.");
  if (d.link) partes.push(`Ver a cobrança e pagar: ${d.link}`);
  partes.push(`${d.escritorio}${d.contato ? ` · ${d.contato}` : ""}`);
  return partes.join("\n\n");
}

/** Número com DDI 55 (12 ou 13 dígitos) ou null. */
export function numeroWhatsapp(...candidatos: (string | null | undefined)[]) {
  for (const c of candidatos) {
    let d = (c ?? "").replace(/\D/g, "");
    if (d.length === 10 || d.length === 11) d = `55${d}`;
    if (/^55[0-9]{10,11}$/.test(d)) return d;
  }
  return null;
}

/** Link que abre o WhatsApp (aplicativo ou WhatsApp Web) na conversa, com a mensagem pronta. */
export function linkWhatsapp(numero: string, texto: string) {
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}
