import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { EditorModelo } from "@/components/advocacia/documentos";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { modeloPronto } from "@/lib/advocacia/modelos";

export const metadata: Metadata = { title: "Modelo do escritório" };

export default async function PaginaModeloAdv({ params }: PageProps<"/e/[empresaId]/advocacia/modelos/[modeloId]">) {
  const { empresaId, modeloId } = await params;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const { data: m } = await ctx.supabase
    .from("adv_modelos")
    .select("id, titulo, categoria, descricao, conteudo, base_codigo, ativo")
    .eq("id", modeloId)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (!m) notFound();
  const origem = modeloPronto(m.base_codigo);
  return (
    <>
      <CabecalhoPagina
        titulo={m.titulo}
        descricao={origem ? `Personalizado a partir do modelo pronto “${origem.titulo}”.` : "Modelo criado pelo escritório."}
        voltar={{ href: `/e/${empresaId}/advocacia/modelos`, rotulo: "Modelos" }}
      />
      <EditorModelo empresaId={empresaId} modelo={m} />
    </>
  );
}
