import type { Metadata } from "next";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent } from "@/components/ui/card";
import { EscolhaRelatorio } from "@/components/relatorios/escolha-relatorio";
import { ClinicaIndisponivel } from "@/components/veterinaria/comuns";
import { hojeClinica, obterContextoClinica } from "@/lib/veterinaria/contexto";
import { ORDEM_RELATORIOS_VET, RELATORIOS_VET } from "@/lib/relatorios/veterinaria";

export const metadata: Metadata = { title: "Relatórios da clínica" };

export default async function RelatoriosClinicaVeterinaria({ params, searchParams }: PageProps<"/e/[empresaId]/veterinaria/relatorios">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoClinica(empresaId);
  if (!ctx.recepcao) return <ClinicaIndisponivel empresaId={empresaId} equipe={ctx.equipe} ativa={ctx.clinicaAtiva} />;
  const { data: veterinarios } = await ctx.supabase.from("vet_veterinarios").select("id, nome, ativo").eq("empresa_id", empresaId).order("ativo", { ascending: false }).order("nome");
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  return (
    <>
      <CabecalhoPagina
        titulo="Relatórios da clínica"
        descricao="Os atendimentos do período (por tipo e por veterinário) e as contas (cobrado, pago e o que falta receber). O PDF abre pronto para imprimir; o Excel traz todos os detalhes."
        voltar={{ href: `/e/${empresaId}/veterinaria`, rotulo: "Painel da clínica" }}
      />
      <Card>
        <CardContent className="pt-5">
          <EscolhaRelatorio
            endpoint="/api/veterinaria/relatorios"
            empresaId={empresaId}
            relatorios={ORDEM_RELATORIOS_VET.map((t) => ({ tipo: t, titulo: RELATORIOS_VET[t].titulo, descricao: RELATORIOS_VET[t].descricao, selecao: RELATORIOS_VET[t].selecao, periodo: "intervalo" as const }))}
            selecao={{
              parametro: "veterinario",
              rotulo: "Veterinário",
              todos: "Todos os veterinários",
              escolher: "Escolha o veterinário…",
              falta: "Escolha o veterinário.",
              opcoes: (veterinarios ?? []).map((v) => ({ id: v.id, nome: v.ativo ? v.nome : `${v.nome} (inativo)` })),
            }}
            inicial={{ relatorio: um(sp.relatorio), selecao: um(sp.veterinario) }}
            hoje={hojeClinica()}
          />
        </CardContent>
      </Card>
    </>
  );
}
