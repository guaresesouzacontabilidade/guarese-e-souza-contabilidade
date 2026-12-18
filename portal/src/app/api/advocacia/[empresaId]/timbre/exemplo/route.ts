import { NextResponse, type NextRequest } from "next/server";
import { obterEmpresasDoUsuario, sessaoApi } from "@/lib/auth/sessao";
import { identidadeArquivo } from "@/lib/advocacia/dados";
import { docxDocumento } from "@/lib/advocacia/docx";
import { pdfDocumento } from "@/lib/advocacia/pdf";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PARAGRAFO =
  "Este é um texto de exemplo, sem dados de clientes, para conferir como os documentos do escritório saem no papel timbrado: onde o texto começa e termina, se as margens deixam a arte do cabeçalho, do rodapé e das laterais livre e se a leitura fica confortável.";

/** Texto de exemplo com título, subtítulos, lista e mais de uma folha (para ver o número da página). */
const CONTEUDO = [
  "# EXEMPLO DE DOCUMENTO",
  ">> Conferência do papel timbrado e das margens",
  PARAGRAFO,
  "## I — PRIMEIRO TÓPICO",
  `${PARAGRAFO} **Trecho em negrito** para conferir o destaque.`,
  PARAGRAFO,
  "## II — SEGUNDO TÓPICO",
  "- primeiro item da lista de exemplo;",
  "- segundo item da lista de exemplo;",
  "- terceiro item da lista de exemplo.",
  PARAGRAFO,
  PARAGRAFO,
  "## III — TERCEIRO TÓPICO",
  PARAGRAFO,
  PARAGRAFO,
  PARAGRAFO,
  ">> Palmas/TO, data do documento",
  ">> _______________________________________",
  ">> **NOME DO ADVOGADO**",
  ">> OAB/UF nº 00.000",
].join("\n\n");

/** Exemplo em PDF (?formato=pdf) ou Word (?formato=docx) no papel timbrado atual do escritório. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ empresaId: string }> }) {
  const { empresaId } = await params;
  const s = await sessaoApi();
  if (!s) return new NextResponse("Sessão expirada. Entre novamente.", { status: 401 });
  if (!UUID.test(empresaId)) return new NextResponse("Parâmetros inválidos.", { status: 400 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  if (!acesso || acesso.gestao_modalidade !== "advocacia") return new NextResponse("Acesso negado.", { status: 403 });
  const formato = req.nextUrl.searchParams.get("formato") === "docx" ? "docx" : "pdf";
  try {
    const entrada = { titulo: "Exemplo do papel timbrado", conteudo: CONTEUDO, rascunho: false, escritorio: await identidadeArquivo(s.supabase, empresaId) };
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
    console.error("Falha ao gerar o exemplo do papel timbrado", e);
    return new NextResponse("Não foi possível gerar o exemplo. Tente novamente.", { status: 500 });
  }
}
