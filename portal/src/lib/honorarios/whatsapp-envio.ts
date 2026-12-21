import "server-only";
import { diasEntre } from "@/lib/competencia";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";
import { pixDaCobranca, valorParaPagar, type LinhaCobranca } from "./montar";
import { linkWhatsapp, numeroWhatsapp, textoWhatsapp, tipoDoWhatsapp } from "./whatsapp-manual";

export interface FichaContato {
  contato_nome: string | null;
  contato_whatsapp: string | null;
}

export interface WhatsappPronto {
  numero: string;
  valor: string;
  texto: string;
  url: string;
}

/**
 * Mensagem do WhatsApp de uma cobrança em aberto, com o valor de hoje (multa e
 * juros depois do vencimento) e o Pix desse valor; null sem número do cliente.
 */
export function montarWhatsappCobranca(
  c: LinhaCobranca,
  ficha: FichaContato | null,
  etapa: "emissao" | "lembrete" | "avulso",
  opcoes: { hoje: string; site: string; escritorio: string; mensagensEditadas: unknown },
): WhatsappPronto | null {
  const numero = numeroWhatsapp(c.contato_whatsapp, ficha?.contato_whatsapp);
  if (!numero || c.situacao !== "aberta") return null;
  const pagar = valorParaPagar(c, opcoes.hoje);
  const cliente = ficha?.contato_nome?.trim() || c.pagador_nome;
  const texto = textoWhatsapp({
    tipo: tipoDoWhatsapp(etapa, c.vencimento, opcoes.hoje),
    mensagensEditadas: opcoes.mensagensEditadas,
    variaveis: {
      cliente,
      descricao: c.descricao,
      valor: formatarMoeda(c.valor),
      vencimento: formatarData(c.vencimento),
      dias: String(Math.abs(diasEntre(opcoes.hoje, c.vencimento))),
      valor_atualizado: formatarMoeda(pagar.valor),
      valor_pago: formatarMoeda(c.valor_pago ?? c.valor),
      data_pagamento: formatarData(c.pago_em),
      escritorio: opcoes.escritorio,
    },
    pix: pixDaCobranca(c, pagar.valor),
    link: c.token_publico ? `${opcoes.site}/pagar/${c.token_publico}` : null,
    escritorio: opcoes.escritorio,
  });
  return { numero, valor: pagar.valor, texto, url: linkWhatsapp(numero, texto) };
}
