import type { Metadata } from "next";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { Card, CardContent } from "@/components/ui/card";
import { EscolhaRelatorio } from "@/components/relatorios/escolha-relatorio";
import { hojeISO } from "@/lib/competencia";
import { ORDEM_RELATORIOS_NOTAS, RELATORIOS_NOTAS, TIPOS_NOTA, tiposDeNotaPermitidos } from "@/lib/relatorios/notas";

export const metadata: Metadata = { title: "Relatório de notas emitidas" };

export default async function RelatorioNotasEmitidas({ params, searchParams }: PageProps<"/e/[empresaId]/relatorio-notas">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  const tipos = tiposDeNotaPermitidos((p) => ctx.pode(p as never));
  if (!tipos.length) {
    return (
      <>
        <CabecalhoPagina titulo="Relatório de notas emitidas" />
        <Alerta tom="info">Seu acesso não inclui a emissão de notas desta empresa.</Alerta>
      </>
    );
  }
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  return (
    <>
      <CabecalhoPagina
        titulo="Relatório de notas emitidas"
        descricao="As notas emitidas pelo portal no período: totais por tipo e por mês, por cliente e a lista com a situação de cada uma. O PDF abre pronto para imprimir; o Excel traz também a chave de acesso."
      />
      <Card>
        <CardContent className="pt-5">
          <EscolhaRelatorio
            endpoint="/api/notas-emitidas"
            empresaId={empresaId}
            relatorios={ORDEM_RELATORIOS_NOTAS.map((t) => ({ tipo: t, titulo: RELATORIOS_NOTAS[t].titulo, descricao: RELATORIOS_NOTAS[t].descricao, selecao: "opcional" as const, periodo: "intervalo" as const }))}
            selecao={{
              parametro: "nota",
              rotulo: "Tipo de nota",
              todos: "Todos os tipos",
              escolher: "Escolha o tipo…",
              falta: "Escolha o tipo de nota.",
              opcoes: tipos.map((t) => ({ id: t, nome: TIPOS_NOTA[t] })),
            }}
            inicial={{ relatorio: um(sp.relatorio), selecao: um(sp.nota) }}
            hoje={hojeISO()}
          />
        </CardContent>
      </Card>
    </>
  );
}
