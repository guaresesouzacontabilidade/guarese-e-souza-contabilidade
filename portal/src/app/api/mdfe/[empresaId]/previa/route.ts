import { NextResponse, type NextRequest } from "next/server";
import { obterEmpresasDoUsuario, sessaoApi } from "@/lib/auth/sessao";
import { previaMdfe, type PedidoMdfe } from "@/lib/mdfe-emissao/acoes";
import { montarMdfe } from "@/lib/mdfe-emissao/mdfe";
import { gerarDamdfe } from "@/lib/mdfe-emissao/damdfe";
import { textoXml } from "@/lib/fiscal/xml-assinatura";
import { logoDoCliente } from "@/lib/marca/logos-relatorio";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Prévia do DAMDFE para conferência (marca "PRÉVIA", sem protocolo, sem
 * assinatura e sem valor fiscal), montada com as mesmas regras da emissão.
 * Funciona antes de ligar a emissão: nada é enviado à SEFAZ nem gravado.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/mdfe/[empresaId]/previa">) {
  const { empresaId } = await ctx.params;
  if (!UUID.test(empresaId)) return new NextResponse("Empresa inválida.", { status: 400 });
  const s = await sessaoApi();
  if (!s) return new NextResponse("Entre de novo no portal.", { status: 401 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  if (!acesso?.permissoes.has("cte.emitir")) return new NextResponse("Acesso negado.", { status: 403 });
  let pedido: PedidoMdfe;
  try {
    pedido = (await req.json()) as PedidoMdfe;
  } catch {
    return new NextResponse("Pedido inválido.", { status: 400 });
  }
  const r = await previaMdfe(empresaId, pedido);
  if (!r.ok || !r.dados) return new NextResponse(r.mensagem ?? "Não foi possível montar a prévia.", { status: 422 });
  const { data: cfg } = await s.supabase.from("mdfe_config").select("ambiente, serie, proximo_numero_homologacao, proximo_numero_producao").eq("empresa_id", empresaId).maybeSingle();
  const ambiente = (cfg?.ambiente ?? "homologacao") as "homologacao" | "producao";
  const numero = Number((ambiente === "producao" ? cfg?.proximo_numero_producao : cfg?.proximo_numero_homologacao) ?? 1);
  const m = montarMdfe({ ...r.dados.dados, ambiente, emitidoEm: new Date(), serie: cfg?.serie ?? 1, numero, codigoNumerico: "10000000" });
  const xml = `<MDFe xmlns="http://www.portalfiscal.inf.br/mdfe"><infMDFe Id="${m.id}" versao="3.00">${m.filhos}</infMDFe><infMDFeSupl><qrCodMDFe>${textoXml(m.qrCode)}</qrCodMDFe></infMDFeSupl></MDFe>`;
  const logo = await logoDoCliente(s.supabase, acesso.logo_path);
  const pdf = await gerarDamdfe(xml, { logo: logo?.dados ?? null });
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="Previa-DAMDFE.pdf"', "Cache-Control": "no-store" },
  });
}
