import { NextResponse, type NextRequest } from "next/server";
import { obterEmpresasDoUsuario, sessaoApi } from "@/lib/auth/sessao";
import { formatarDataHora } from "@/lib/formatos";
import { montarCabecalho, nomeArquivo } from "@/lib/relatorios/cabecalho";
import { logosDaEmpresa } from "@/lib/marca/logos-relatorio";
import { gerarPdf } from "@/lib/relatorios/pdf";
import { bufferPlanilha, novaPasta } from "@/lib/relatorios/excel";
import { pdfSecoes, planilhaSecoes } from "@/lib/relatorios/secoes";
import { lerParametrosVet, montarRelatorioVet } from "@/lib/relatorios/veterinaria";
import { hojeClinica } from "@/lib/veterinaria/contexto";

export const maxDuration = 60;

const UUID = /^[0-9a-f-]{36}$/i;

/** Relatórios da clínica veterinária (atendimentos e contas) em PDF (para imprimir) ou Excel, para a recepção e o responsável. */
export async function GET(req: NextRequest) {
  const s = await sessaoApi();
  if (!s) return new NextResponse("Sessão expirada. Entre novamente.", { status: 401 });
  const sp = req.nextUrl.searchParams;
  const empresaId = sp.get("empresa") ?? "";
  const formato = sp.get("formato") === "xlsx" ? "xlsx" : "pdf";
  if (!UUID.test(empresaId)) return new NextResponse("Empresa inválida.", { status: 400 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  if (!acesso || !acesso.loja || acesso.gestao_modalidade !== "veterinaria" || !acesso.permissoes.has("gestao.vender")) return new NextResponse("Acesso negado.", { status: 403 });

  const hoje = hojeClinica();
  const p = lerParametrosVet(Object.fromEntries(sp.entries()), hoje);
  if ("erro" in p) return new NextResponse(p.erro, { status: 400 });

  try {
    let nomeVeterinario: string | null = null;
    if (p.veterinario) {
      const { data } = await s.supabase.from("vet_veterinarios").select("nome").eq("empresa_id", empresaId).eq("id", p.veterinario).maybeSingle();
      if (!data) return new NextResponse("Veterinário não encontrado.", { status: 404 });
      nomeVeterinario = data.nome;
    }
    const r = await montarRelatorioVet(s.supabase, empresaId, p, nomeVeterinario);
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
          situacao: "Dados da clínica no portal",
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
      p_detalhes: { tipo: `veterinaria_${p.tipo}`, formato, inicio: p.inicio, fim: p.fim, veterinario: p.veterinario },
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
    console.error("Falha ao gerar relatório da clínica veterinária", e);
    return new NextResponse("Não foi possível gerar o arquivo. Tente novamente.", { status: 500 });
  }
}
