import type { Metadata } from "next";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { MotoristasMdfe, VeiculosMdfe, type MotoristaCadastro, type VeiculoCadastro } from "@/components/mdfe/cadastros";
import { mensagemErro } from "@/lib/acoes";

export const metadata: Metadata = { title: "Caminhões e motoristas" };

export default async function CadastrosMdfe({ params }: PageProps<"/e/[empresaId]/mdfe/cadastros">) {
  const { empresaId } = await params;
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("cte.emitir")) return <Alerta tom="alerta">Seu acesso não inclui a emissão de MDF-e desta empresa.</Alerta>;
  const { data, error } = await ctx.supabase.rpc("mdfe_cadastros", { p_empresa_id: empresaId });
  if (error) return <Alerta tom="perigo">Não foi possível carregar os cadastros: {mensagemErro(error)}</Alerta>;
  const c = data as unknown as { veiculos: VeiculoCadastro[]; motoristas: MotoristaCadastro[] };
  return (
    <>
      <CabecalhoPagina
        titulo="Caminhões e motoristas"
        descricao="Os veículos e os motoristas que entram no MDF-e. O veículo é o mesmo da Rentabilidade da frota."
        voltar={{ href: `/e/${empresaId}/mdfe`, rotulo: "MDF-e" }}
      />
      <div className="space-y-4">
        <VeiculosMdfe empresaId={empresaId} veiculos={c.veiculos} />
        <MotoristasMdfe empresaId={empresaId} motoristas={c.motoristas} />
      </div>
    </>
  );
}
