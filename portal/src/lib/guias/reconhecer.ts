import "server-only";
import type { ClienteAdmin } from "@/lib/supabase/admin";
import { lerGuiaDoTexto } from "@/lib/guias/leitura-pdf";

/**
 * Guia publicada pelo escritório: com o texto do PDF lido (em segundo plano,
 * depois do envio), confere se é um DAS ou um DARF e
 *  - se foi enviada como recibo/protocolo ou "outros", passa a ser guia de imposto;
 *  - preenche o vencimento e o valor que ficaram em branco (o que a equipe
 *    digitou não é trocado);
 *  - liga a guia à etapa de pagamento da mesma obrigação, quando o arquivo foi
 *    anexado numa etapa anterior (apuração ou entrega) e o pagamento ainda está
 *    sem guia.
 * Assim a guia aparece na agenda e na central de impostos do cliente. Fica no
 * histórico do documento.
 */
const VIRAM_GUIA = new Set(["esc_protocolo", "esc_outros"]);

interface DocumentoBase {
  id: string;
  empresa_id: string;
  direcao: string;
  categoria_codigo: string;
  competencia: string;
}

export async function reconhecerGuia(admin: ClienteAdmin, doc: DocumentoBase, texto: string | null | undefined) {
  if (doc.direcao !== "escritorio") return null;
  const guia = lerGuiaDoTexto(texto);
  if (!guia) return null;

  const { data: atual } = await admin
    .from("documentos")
    .select("categoria_codigo, competencia, vencimento, valor, excluido_em")
    .eq("id", doc.id)
    .single();
  if (!atual || atual.excluido_em) return null;
  const ehGuia = atual.categoria_codigo === "esc_guia";
  if (!ehGuia && !VIRAM_GUIA.has(atual.categoria_codigo)) return null;

  const vencimento = atual.vencimento ?? guia.vencimento;
  const valor = atual.valor ?? guia.valor;
  const mudou = !ehGuia || vencimento !== atual.vencimento || valor !== atual.valor;
  if (mudou) {
    const { error } = await admin.from("documentos").update({ categoria_codigo: "esc_guia", vencimento, valor }).eq("id", doc.id);
    if (error) throw new Error(`Não foi possível marcar a guia: ${error.message}`);
    await admin.from("documento_historico").insert({
      documento_id: doc.id,
      empresa_id: doc.empresa_id,
      acao: "reclassificado",
      detalhes: {
        categoria_anterior: atual.categoria_codigo,
        categoria_nova: "esc_guia",
        competencia_anterior: atual.competencia,
        competencia_nova: atual.competencia,
        vencimento,
        valor,
      },
      motivo: `${guia.tipo === "das" ? "DAS" : "DARF"} reconhecido pelo conteúdo do PDF: virou guia de imposto, com vencimento e valor lidos da guia.`,
    });
  }

  // Anexada na apuração ou na entrega: liga à etapa de pagamento da mesma obrigação e mês
  const { data: ligadas } = await admin
    .from("tarefas")
    .select("empresa_id, obrigacao_id, competencia")
    .eq("comprovante_documento_id", doc.id)
    .neq("etapa", "pagamento");
  let pagamentoLigado = false;
  for (const t of ligadas ?? []) {
    const { data: pagamento } = await admin
      .from("tarefas")
      .select("id, valor")
      .eq("empresa_id", t.empresa_id)
      .eq("obrigacao_id", t.obrigacao_id)
      .eq("competencia", t.competencia)
      .eq("etapa", "pagamento")
      .is("guia_documento_id", null)
      .maybeSingle();
    if (!pagamento) continue;
    await admin
      .from("tarefas")
      .update({ guia_documento_id: doc.id, ...(pagamento.valor == null && valor != null ? { valor } : {}) })
      .eq("id", pagamento.id)
      .is("guia_documento_id", null);
    pagamentoLigado = true;
  }

  // Etapa de pagamento que já aponta para esta guia: completa o valor que ficou em branco
  if (valor != null) {
    await admin.from("tarefas").update({ valor }).eq("guia_documento_id", doc.id).eq("etapa", "pagamento").is("valor", null);
  }

  return { tipo: guia.tipo, reclassificada: !ehGuia, vencimento, valor, pagamentoLigado };
}
