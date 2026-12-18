import { NextResponse, type NextRequest } from "next/server";
import { obterEmpresasDoUsuario, sessaoApi } from "@/lib/auth/sessao";
import { dadosRequisicao } from "@/lib/requisicao";
import { gerarDamdfe } from "@/lib/mdfe-emissao/damdfe";
import { logoDoCliente } from "@/lib/marca/logos-relatorio";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * DAMDFE (PDF), XML do MDF-e (mdfeProc) ou XML de um evento (encerramento,
 * cancelamento, inclusão de motorista) de um MDF-e emitido pelo portal. O XML
 * vem do banco com as regras de acesso do usuário (só quem emite ou configura
 * o CT-e/MDF-e da empresa); o PDF é gerado na hora a partir dele.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/mdfe/[empresaId]/[id]">) {
  const { empresaId, id } = await ctx.params;
  if (!UUID.test(empresaId) || !UUID.test(id)) return new NextResponse("MDF-e inválido.", { status: 400 });
  const s = await sessaoApi();
  if (!s) return NextResponse.redirect(new URL(`/login?proximo=${encodeURIComponent(`/e/${empresaId}/mdfe/${id}`)}`, req.url));
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  if (!acesso || !(acesso.permissoes.has("cte.emitir") || acesso.permissoes.has("cte.configurar"))) return new NextResponse("Acesso negado.", { status: 403 });

  const { data: m } = await s.supabase.from("mdfe_emissoes").select("id, xml_autorizado, chave, numero, situacao").eq("id", id).eq("empresa_id", empresaId).maybeSingle();
  if (!m?.xml_autorizado || !m.chave) return new NextResponse("MDF-e ainda não autorizado.", { status: 404 });
  const pedido = req.nextUrl.searchParams.get("formato");
  const formato = pedido === "xml" || pedido === "evento" ? pedido : "pdf";
  const { ip, userAgent } = await dadosRequisicao();
  await s.supabase.rpc("registrar_evento", {
    p_acao: "exportacao",
    p_entidade: "mdfe_emissoes",
    p_entidade_id: m.id,
    p_empresa_id: empresaId,
    p_detalhes: { formato },
    p_ip: ip ?? undefined,
    p_user_agent: userAgent ?? undefined,
  });
  const cabecalhoXml = (nome: string) => ({
    "Content-Type": "application/xml; charset=utf-8",
    "Content-Disposition": `attachment; filename="${nome}.xml"`,
    "Cache-Control": "no-store",
  });

  if (formato === "evento") {
    const eventoId = req.nextUrl.searchParams.get("evento") ?? "";
    if (!UUID.test(eventoId)) return new NextResponse("Evento inválido.", { status: 400 });
    const { data: ev } = await s.supabase.from("mdfe_eventos").select("tipo, sequencia, xml").eq("id", eventoId).eq("emissao_id", id).maybeSingle();
    if (!ev?.xml) return new NextResponse("Evento sem XML registrado.", { status: 404 });
    const nome = `${ev.tipo === "encerramento" ? "Encerramento" : ev.tipo === "cancelamento" ? "Cancelamento" : `Condutor-${ev.sequencia}`}-MDFe-${m.numero}-${m.chave}`;
    return new NextResponse(ev.xml, { headers: cabecalhoXml(nome) });
  }
  const nome = `MDFe-${m.numero}-${m.chave}`;
  if (formato === "xml") return new NextResponse(m.xml_autorizado, { headers: cabecalhoXml(nome) });
  const logo = await logoDoCliente(s.supabase, acesso.logo_path);
  const pdf = await gerarDamdfe(m.xml_autorizado, {
    situacao: m.situacao === "cancelada" ? "cancelado" : m.situacao === "encerrada" ? "encerrado" : null,
    logo: logo?.dados ?? null,
  });
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nome}.pdf"`, "Cache-Control": "no-store" },
  });
}
