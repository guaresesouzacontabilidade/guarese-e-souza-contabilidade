import type { Metadata } from "next";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { Card, CardContent } from "@/components/ui/card";
import { EscolhaRelatorio } from "@/components/relatorios/escolha-relatorio";
import { hojeISO, ultimoDiaDoMes } from "@/lib/competencia";
import { ORDEM_RELATORIOS_PAGAMENTOS, RELATORIOS_PAGAMENTOS } from "@/lib/relatorios/pagamentos";

export const metadata: Metadata = { title: "Relatórios de guias e vencimentos" };

export default async function RelatorioPagamentos({ params, searchParams }: PageProps<"/e/[empresaId]/relatorio-pagamentos">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  const tipos = ctx.pode("documentos.ver") ? ORDEM_RELATORIOS_PAGAMENTOS.filter((t) => !ctx.acesso.ferramentas_desligadas.includes(RELATORIOS_PAGAMENTOS[t].ferramenta)) : [];
  if (!tipos.length) {
    return (
      <>
        <CabecalhoPagina titulo="Relatórios de guias e vencimentos" />
        <Alerta tom="info">{ctx.pode("documentos.ver") ? "A Agenda de pagamentos e os Vencimentos não fazem parte do atendimento desta empresa." : "Seu acesso não inclui os documentos desta empresa."}</Alerta>
      </>
    );
  }
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const hoje = hojeISO();
  return (
    <>
      <CabecalhoPagina
        titulo="Relatórios de guias e vencimentos"
        descricao="As guias de impostos do período (pagas e a pagar) e os documentos com validade da empresa. O PDF abre pronto para imprimir; o Excel traz todos os detalhes."
      />
      <Card>
        <CardContent className="pt-5">
          <EscolhaRelatorio
            endpoint="/api/relatorios-pagamentos"
            empresaId={empresaId}
            relatorios={tipos.map((t) => ({ tipo: t, titulo: RELATORIOS_PAGAMENTOS[t].titulo, descricao: RELATORIOS_PAGAMENTOS[t].descricao, selecao: "nenhuma" as const, periodo: RELATORIOS_PAGAMENTOS[t].periodo }))}
            inicial={{ relatorio: um(sp.relatorio), selecao: "" }}
            hoje={hoje}
            periodoInicial={{ inicio: `${hoje.slice(0, 7)}-01`, fim: ultimoDiaDoMes(hoje.slice(0, 7)) }}
          />
        </CardContent>
      </Card>
    </>
  );
}
