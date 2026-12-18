import { NextResponse, type NextRequest } from "next/server";
import { obterEmpresasDoUsuario, sessaoApi } from "@/lib/auth/sessao";
import { hojeISO } from "@/lib/competencia";
import { formatarDataHora } from "@/lib/formatos";
import { montarCabecalho, nomeArquivo } from "@/lib/relatorios/cabecalho";
import { logosDaEmpresa } from "@/lib/marca/logos-relatorio";
import { gerarPdf } from "@/lib/relatorios/pdf";
import { bufferPlanilha, novaPasta } from "@/lib/relatorios/excel";
import { pdfSecoes, planilhaSecoes } from "@/lib/relatorios/secoes";
import { lerParametrosNotas, montarRelatorioNotas, tiposDeNotaPermitidos } from "@/lib/relatorios/notas";

export const maxDuration = 60;

const UUID = /^[0-9a-f-]{36}$/i;

/** Relatório das notas emitidas pelo portal (só os tipos que o acesso da pessoa permite), em PDF ou Excel. */
export async function GET(req: NextRequest) {
  const s = await sessaoApi();
  if (!s) return new NextResponse("Sessão expirada. Entre novamente.", { status: 401 });
  const sp = req.nextUrl.searchParams;
  const empresaId = sp.get("empresa") ?? "";
  const formato = sp.get("formato") === "xlsx" ? "xlsx" : "pdf";
  if (!UUID.test(empresaId)) return new NextResponse("Empresa inválida.", { status: 400 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  const tipos = acesso ? tiposDeNotaPermitidos((p) => acesso.permissoes.has(p as never)) : [];
  if (!acesso || !tipos.length) return new NextResponse("Acesso negado.", { status: 403 });

  const p = lerParametrosNotas(Object.fromEntries(sp.entries()), hojeISO());
  if ("erro" in p) return new NextResponse(p.erro, { status: 400 });
  if (p.nota && !tipos.includes(p.nota)) return new NextResponse("Seu acesso não inclui esse tipo de nota.", { status: 403 });

  try {
    const r = await montarRelatorioNotas(s.supabase, empresaId, p, tipos);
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
          situacao: "Notas emitidas pelo portal",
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
      p_detalhes: { tipo: `notas_${p.tipo}`, formato, inicio: p.inicio, fim: p.fim, nota: p.nota },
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
    console.error("Falha ao gerar relatório de notas", e);
    return new NextResponse("Não foi possível gerar o arquivo. Tente novamente.", { status: 500 });
  }
}
