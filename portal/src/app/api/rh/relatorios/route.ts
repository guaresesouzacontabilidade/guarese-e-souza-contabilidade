import { NextResponse, type NextRequest } from "next/server";
import { obterEmpresasDoUsuario, sessaoApi } from "@/lib/auth/sessao";
import { hojeISO } from "@/lib/competencia";
import { formatarDataHora } from "@/lib/formatos";
import { montarCabecalho, nomeArquivo } from "@/lib/relatorios/cabecalho";
import { logosDaEmpresa } from "@/lib/marca/logos-relatorio";
import { gerarPdf } from "@/lib/relatorios/pdf";
import { bufferPlanilha, novaPasta } from "@/lib/relatorios/excel";
import { pdfSecoes, planilhaSecoes } from "@/lib/relatorios/secoes";
import { RELATORIOS_RH, lerParametrosRh, montarRelatorioRh } from "@/lib/relatorios/rh";

export const maxDuration = 60;

const UUID = /^[0-9a-f-]{36}$/i;

/** Relatórios da equipe (funcionários e tarefas) em PDF (para imprimir) ou Excel. As tarefas são só do responsável pelo RH. */
export async function GET(req: NextRequest) {
  const s = await sessaoApi();
  if (!s) return new NextResponse("Sessão expirada. Entre novamente.", { status: 401 });
  const sp = req.nextUrl.searchParams;
  const empresaId = sp.get("empresa") ?? "";
  const formato = sp.get("formato") === "xlsx" ? "xlsx" : "pdf";
  if (!UUID.test(empresaId)) return new NextResponse("Empresa inválida.", { status: 400 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  const gestor = Boolean(acesso?.permissoes.has("rh.gerenciar"));
  if (!acesso || acesso.ferramentas_desligadas.includes("escalas") || !(gestor || acesso.permissoes.has("escalas.gerenciar"))) return new NextResponse("Acesso negado.", { status: 403 });

  const hoje = hojeISO();
  const p = lerParametrosRh(Object.fromEntries(sp.entries()), hoje);
  if ("erro" in p) return new NextResponse(p.erro, { status: 400 });
  if (RELATORIOS_RH[p.tipo].gestor && !gestor) return new NextResponse("As tarefas da equipe são só para o responsável pelo RH.", { status: 403 });

  try {
    let nomeFuncionario: string | null = null;
    if (p.funcionario) {
      const { data } = await s.supabase.from("escala_funcionarios").select("nome").eq("empresa_id", empresaId).eq("id", p.funcionario).maybeSingle();
      if (!data) return new NextResponse("Funcionário não encontrado.", { status: 404 });
      nomeFuncionario = data.nome;
    }
    const r = await montarRelatorioRh(s.supabase, empresaId, p, hoje, nomeFuncionario);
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
      p_detalhes: { tipo: `rh_${p.tipo}`, formato, inicio: p.tipo === "tarefas" ? p.inicio : null, fim: p.tipo === "tarefas" ? p.fim : null, funcionario: p.funcionario },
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
    console.error("Falha ao gerar relatório da equipe", e);
    return new NextResponse("Não foi possível gerar o arquivo. Tente novamente.", { status: 500 });
  }
}
