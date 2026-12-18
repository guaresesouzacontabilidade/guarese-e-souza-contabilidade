import type { Metadata } from "next";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent } from "@/components/ui/card";
import { FisioIndisponivel } from "@/components/fisioterapia/comuns";
import { EscolhaRelatorio } from "@/components/relatorios/escolha-relatorio";
import { obterContextoFisio } from "@/lib/fisioterapia/contexto";
import { hojeClinica } from "@/lib/veterinaria/contexto";
import { ORDEM_RELATORIOS_FISIO, RELATORIOS_FISIO } from "@/lib/relatorios/fisioterapia";

export const metadata: Metadata = { title: "Relatórios da clínica" };

/** Relatórios da clínica: atendimentos, faltas, pacotes, repasse (só o responsável) e recebimentos. */
export default async function RelatoriosClinica({ params, searchParams }: PageProps<"/e/[empresaId]/fisioterapia/relatorios">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoFisio(empresaId);
  const pode = ctx.clinicaAtiva && (ctx.pode("gestao.vender") || ctx.gerente);
  if (!pode) return <FisioIndisponivel empresaId={empresaId} equipe={ctx.equipe} ativa={ctx.clinicaAtiva} />;
  const { data: profissionais } = await ctx.supabase.from("fisio_profissionais").select("id, nome, ativo").eq("empresa_id", empresaId).order("ativo", { ascending: false }).order("nome");
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  return (
    <>
      <CabecalhoPagina
        titulo="Relatórios da clínica"
        descricao="Escolha o relatório, o profissional e o período. O PDF abre pronto para imprimir; o Excel baixa com os filtros nas colunas. Nenhum relatório traz o prontuário."
        voltar={{ href: `/e/${empresaId}/fisioterapia`, rotulo: "Painel da clínica" }}
      />
      <Card>
        <CardContent className="pt-5">
          <EscolhaRelatorio
            endpoint="/api/fisioterapia/relatorios"
            empresaId={empresaId}
            relatorios={ORDEM_RELATORIOS_FISIO.filter((t) => !RELATORIOS_FISIO[t].gerente || ctx.gerente).map((t) => {
              const r = RELATORIOS_FISIO[t];
              return { tipo: t, titulo: r.titulo, descricao: r.descricao, selecao: r.profissional === "opcional" ? "opcional" : "nenhuma", periodo: r.periodo };
            })}
            selecao={{
              parametro: "profissional",
              rotulo: "Profissional",
              todos: "Todos os profissionais",
              escolher: "Escolha o profissional…",
              falta: "Escolha o profissional.",
              opcoes: (profissionais ?? []).map((x) => ({ id: x.id, nome: `${x.nome}${x.ativo ? "" : " (inativo)"}` })),
            }}
            inicial={{ relatorio: um(sp.relatorio), selecao: um(sp.profissional) }}
            hoje={hojeClinica()}
          />
        </CardContent>
      </Card>
    </>
  );
}
