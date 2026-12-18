import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent } from "@/components/ui/card";
import { EscolhaRelatorio } from "@/components/relatorios/escolha-relatorio";
import { hojeISO } from "@/lib/competencia";
import { carregarFuncionarios, obterContextoRh } from "@/lib/rh/dados";
import { ORDEM_RELATORIOS_RH, RELATORIOS_RH } from "@/lib/relatorios/rh";

export const metadata: Metadata = { title: "Relatórios da equipe" };

export default async function RelatoriosEquipe({ params, searchParams }: PageProps<"/e/[empresaId]/rh/relatorios">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoRh(empresaId);
  if (!ctx.cadastro) notFound();
  const funcionarios = ctx.gestor ? await carregarFuncionarios(ctx.supabase, empresaId) : [];
  const tipos = ORDEM_RELATORIOS_RH.filter((t) => !RELATORIOS_RH[t].gestor || ctx.gestor);
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  return (
    <>
      <CabecalhoPagina
        titulo="Relatórios da equipe"
        descricao="O cadastro dos funcionários e as tarefas do período (no prazo, com atraso e em aberto). O PDF abre pronto para imprimir; o Excel traz todos os detalhes."
      />
      <Card>
        <CardContent className="pt-5">
          <EscolhaRelatorio
            endpoint="/api/rh/relatorios"
            empresaId={empresaId}
            relatorios={tipos.map((t) => ({ tipo: t, titulo: RELATORIOS_RH[t].titulo, descricao: RELATORIOS_RH[t].descricao, selecao: RELATORIOS_RH[t].selecao, periodo: RELATORIOS_RH[t].periodo }))}
            selecao={
              ctx.gestor
                ? {
                    parametro: "funcionario",
                    rotulo: "Funcionário",
                    todos: "Toda a equipe",
                    escolher: "Escolha o funcionário…",
                    falta: "Escolha o funcionário.",
                    opcoes: funcionarios.map((f) => ({ id: f.id, nome: f.ativo ? f.nome : `${f.nome} (inativo)` })),
                  }
                : undefined
            }
            inicial={{ relatorio: um(sp.relatorio), selecao: um(sp.funcionario) }}
            hoje={hojeISO()}
          />
        </CardContent>
      </Card>
    </>
  );
}
