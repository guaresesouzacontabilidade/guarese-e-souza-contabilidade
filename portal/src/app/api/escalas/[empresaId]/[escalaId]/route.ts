import { NextResponse, type NextRequest } from "next/server";
import { obterEmpresasDoUsuario, sessaoApi } from "@/lib/auth/sessao";
import { gerarArquivoEscala, FORMATOS_ESCALA, type FormatoEscala } from "@/lib/escalas/arquivos";
import { historicoDaGrade } from "@/lib/escalas/gerador";
import { configSchema, gradeSchema } from "@/lib/escalas/tipos";
import { logoDoCliente } from "@/lib/marca/logos-relatorio";
import { formatarDocumento } from "@/lib/formatos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mesAnterior(competencia: string) {
  const [a, m] = competencia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 10);
}

/**
 * Escala do mês para imprimir ou baixar: ?formato=mes (PDF do mês),
 * funcionarios (uma folha por pessoa; &pessoa=<id> para uma só), semana
 * (quem trabalha em cada dia, para o mural) ou excel (planilha). Quem vê as
 * escalas da empresa pode baixar; o banco devolve só a escala que a pessoa
 * pode ver (quem só vê, só as publicadas).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ empresaId: string; escalaId: string }> }) {
  const s = await sessaoApi();
  if (!s) return new NextResponse("Sessão expirada. Entre novamente.", { status: 401 });
  const { empresaId, escalaId } = await params;
  if (!UUID.test(empresaId) || !UUID.test(escalaId)) return new NextResponse("Parâmetros inválidos.", { status: 400 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  if (!acesso || !(acesso.permissoes.has("escalas.gerenciar") || acesso.permissoes.has("escalas.ver"))) return new NextResponse("Acesso negado.", { status: 403 });
  const pedido = req.nextUrl.searchParams.get("formato") ?? "mes";
  if (!FORMATOS_ESCALA.includes(pedido as FormatoEscala)) return new NextResponse("Formato inválido.", { status: 400 });
  const formato = pedido as FormatoEscala;
  const pessoa = req.nextUrl.searchParams.get("pessoa") ?? undefined;
  if (pessoa && !UUID.test(pessoa)) return new NextResponse("Parâmetros inválidos.", { status: 400 });

  const [{ data: escala }, { data: empresa }] = await Promise.all([
    s.supabase.from("escalas").select("nome, competencia, config, grade").eq("id", escalaId).eq("empresa_id", empresaId).maybeSingle(),
    s.supabase.from("empresas").select("razao_social, nome_fantasia, documento, logo_path").eq("id", empresaId).maybeSingle(),
  ]);
  if (!escala || !empresa) return new NextResponse("Escala não encontrada.", { status: 404 });
  const config = configSchema.safeParse(escala.config);
  const grade = gradeSchema.safeParse(escala.grade);
  if (!config.success || !grade.success) return new NextResponse("Esta escala tem dados num formato que o portal não reconhece.", { status: 422 });
  if (pessoa && !config.data.pessoas.some((p) => p.id === pessoa)) return new NextResponse("Funcionário não está nesta escala.", { status: 404 });

  try {
    const { data: anterior } = await s.supabase
      .from("escalas")
      .select("grade")
      .eq("empresa_id", empresaId)
      .eq("competencia", mesAnterior(escala.competencia))
      .order("status", { ascending: true })
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const gAnterior = gradeSchema.safeParse(anterior?.grade ?? {});
    const r = await gerarArquivoEscala(
      formato,
      {
        nome: escala.nome,
        competencia: escala.competencia,
        config: config.data,
        grade: grade.data,
        historico: gAnterior.success ? historicoDaGrade(gAnterior.data) : {},
        empresa: {
          nome: empresa.razao_social,
          documento: `${empresa.documento.length > 11 ? "CNPJ" : "CPF"} ${formatarDocumento(empresa.documento)}`,
          logo: formato === "excel" ? null : await logoDoCliente(s.supabase, empresa.logo_path),
        },
        geradoEm: new Date().toISOString(),
      },
      pessoa,
    );
    return new NextResponse(new Uint8Array(r.arquivo), {
      headers: {
        "Content-Type": r.tipo,
        "Content-Disposition": `${formato === "excel" ? "attachment" : "inline"}; filename="${r.nome}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("Falha ao gerar o arquivo da escala", e);
    return new NextResponse("Não foi possível gerar o arquivo. Tente novamente.", { status: 500 });
  }
}
