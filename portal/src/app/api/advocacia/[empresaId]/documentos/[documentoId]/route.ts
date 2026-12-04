import { NextResponse, type NextRequest } from "next/server";
import { obterEmpresasDoUsuario, sessaoApi } from "@/lib/auth/sessao";
import { carregarEscritorio } from "@/lib/advocacia/dados";
import { docxDocumento } from "@/lib/advocacia/docx";
import { pdfDocumento } from "@/lib/advocacia/pdf";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Documento do escritório de advocacia em PDF (?formato=pdf) ou Word
 * (?formato=docx). O documento é lido com as regras de acesso de quem pediu:
 * só o advogado que pode ler o processo (ou o cliente, sem processo) recebe.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ empresaId: string; documentoId: string }> }) {
  const { empresaId, documentoId } = await params;
  const s = await sessaoApi();
  if (!s) return new NextResponse("Sessão expirada. Entre novamente.", { status: 401 });
  if (!UUID.test(empresaId) || !UUID.test(documentoId)) return new NextResponse("Parâmetros inválidos.", { status: 400 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  if (!acesso || acesso.gestao_modalidade !== "advocacia") return new NextResponse("Acesso negado.", { status: 403 });
  const formato = req.nextUrl.searchParams.get("formato") === "docx" ? "docx" : "pdf";
  try {
    const { data: doc } = await s.supabase.from("adv_documentos").select("titulo, conteudo, status").eq("id", documentoId).eq("empresa_id", empresaId).maybeSingle();
    if (!doc) return new NextResponse("Documento não encontrado.", { status: 404 });
    const escritorio = await carregarEscritorio(s.supabase, empresaId);
    const entrada = {
      titulo: doc.titulo,
      conteudo: doc.conteudo,
      rascunho: doc.status !== "final",
      escritorio: {
        nome: escritorio.nome,
        documento: escritorio.documento,
        registro_oab: escritorio.registro_oab,
        endereco: escritorio.endereco,
        telefone: escritorio.telefone,
        email: escritorio.email,
        logo: escritorio.logo,
      },
    };
    const r = formato === "docx" ? docxDocumento(entrada) : await pdfDocumento(entrada);
    return new NextResponse(new Uint8Array(r.arquivo), {
      headers: {
        "Content-Type": formato === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf",
        "Content-Disposition": `${formato === "docx" ? "attachment" : "inline"}; filename="${r.nome}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("Falha ao gerar o documento do escritório de advocacia", e);
    return new NextResponse("Não foi possível gerar o arquivo. Tente novamente.", { status: 500 });
  }
}
