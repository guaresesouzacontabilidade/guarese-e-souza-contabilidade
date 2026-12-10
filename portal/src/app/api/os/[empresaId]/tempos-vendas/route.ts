import { NextResponse, type NextRequest } from "next/server";
import { obterEmpresasDoUsuario, sessaoApi } from "@/lib/auth/sessao";
import { planilhaTemposVendas } from "@/lib/os/tempos-venda-excel";
import type { LinhaTempoVenda } from "@/lib/os/tempos-venda";
import { formatarData } from "@/lib/formatos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Planilha do indicador das vendas com OS (?inicio=AAAA-MM-DD&fim=AAAA-MM-DD). Só quem gerencia as OS. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ empresaId: string }> }) {
  const s = await sessaoApi();
  if (!s) return new NextResponse("Sessão expirada. Entre novamente.", { status: 401 });
  const { empresaId } = await params;
  const inicio = req.nextUrl.searchParams.get("inicio") ?? "";
  const fim = req.nextUrl.searchParams.get("fim") ?? "";
  if (!UUID.test(empresaId) || !DATA.test(inicio) || !DATA.test(fim)) return new NextResponse("Parâmetros inválidos.", { status: 400 });
  const acesso = (await obterEmpresasDoUsuario()).find((e) => e.id === empresaId);
  if (!acesso || !acesso.permissoes.has("os.gerenciar")) return new NextResponse("Acesso negado.", { status: 403 });
  const { data, error } = await s.supabase.rpc("os_relatorio_vendas", { p_empresa_id: empresaId, p_de: inicio, p_ate: fim });
  if (error) return new NextResponse(error.message, { status: 400 });
  const arquivo = await planilhaTemposVendas((data ?? []) as unknown as LinhaTempoVenda[], `Vendas com OS — ${formatarData(inicio)} a ${formatarData(fim)}`);
  return new NextResponse(new Uint8Array(arquivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="vendas-com-os-${inicio}-a-${fim}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
