import { NextResponse, type NextRequest } from "next/server";
import { obterEmpresasDoUsuario, sessaoApi } from "@/lib/auth/sessao";
import { hojeISO } from "@/lib/competencia";
import { formatarDataHora } from "@/lib/formatos";
import { montarCabecalho, nomeArquivo } from "@/lib/relatorios/cabecalho";
import { logosDaEmpresa } from "@/lib/marca/logos-relatorio";
import { gerarPdf } from "@/lib/relatorios/pdf";
import { bufferPlanilha, novaPasta } from "@/lib/relatorios/excel";
import { pdfSecoes, planilhaSecoes } from "@/lib/relatorios/secoes";
import { RELATORIOS_PAGAMENTOS, lerParametrosPagamentos, montarRelatorioPagamentos } from "@/lib/relatorios/pagamentos";

export const maxDuration = 60;

const UUID = /^[0-9a-f-]{36}$/i;

/** Relatórios das guias (Agenda de pagamentos) e dos Vencimentos em PDF (para imprimir) ou Excel. */
export async function GET(req: NextRequest) {
  const s = await sessaoApi();
  if (!s) return new NextResponse("Sessão expirada. Entre novamente.", { status: 401 });
  const sp = req.nextUrl.searchParams;
  const empresaId = sp.get("empresa") ?? "";
  const formato = sp.get("formato") === "xlsx" ? "xlsx" : "pdf";
  if (!UUID.test(empresaId)) return new NextResponse("Empresa inválida.", { status: 400 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  if (!acesso || !acesso.permissoes.has("documentos.ver")) return new NextResponse("Acesso negado.", { status: 403 });

  const hoje = hojeISO();
  const p = lerParametrosPagamentos(Object.fromEntries(sp.entries()), hoje);
  if ("erro" in p) return new NextResponse(p.erro, { status: 400 });
  if (acesso.ferramentas_desligadas.includes(RELATORIOS_PAGAMENTOS[p.tipo].ferramenta)) return new NextResponse("Esta ferramenta está desligada para esta empresa.", { status: 403 });

  try {
    const r = await montarRelatorioPagamentos(s.supabase, empresaId, p, hoje);
    let arquivo: Buffer;
    if (formato === "pdf") {
      const cab = await montarCabecalho(s.supabase, empresaId, { titulo: r.titulo, subtitulo: r.subtitulo, situacao: "documento" });
      arquivo = await gerarPdf(cab, pdfSecoes(r));
    } else {
      const wb = novaPasta(acesso.razao_social);
      planilhaSecoes(
        wb,
        {
          titulo: r.titulo,
          empresa: acesso.razao_social,
          periodo: r.subtitulo,
          situacao: "Dados do portal",
          geradoEm: formatarDataHora(new Date().toISOString()),
          logos: await logosDaEmpresa(s.supabase, acesso.logo_path),
        },
        r,
      );
      arquivo = await bufferPlanilha(wb);
    }
    await s.supabase.rpc("registrar_evento", {
      p_acao: "exportacao",
      p_entidade: "relatorios",
      p_entidade_id: empresaId,
      p_empresa_id: empresaId,
      p_detalhes: { tipo: p.tipo, formato, inicio: p.tipo === "guias" ? p.inicio : null, fim: p.tipo === "guias" ? p.fim : null },
    });
    const nome = nomeArquivo([r.arquivo, acesso.nome_fantasia || acesso.razao_social], formato);
    return new NextResponse(new Uint8Array(arquivo), {
      headers: {
        "Content-Type": formato === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `${formato === "pdf" ? "inline" : "attachment"}; filename="${nome}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("Falha ao gerar relatório de guias/vencimentos", e);
    return new NextResponse("Não foi possível gerar o arquivo. Tente novamente.", { status: 500 });
  }
}
