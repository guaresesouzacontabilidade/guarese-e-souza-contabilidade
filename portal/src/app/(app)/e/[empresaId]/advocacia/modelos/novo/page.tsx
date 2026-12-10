import type { Metadata } from "next";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { EditorModelo } from "@/components/advocacia/documentos";
import { obterContextoAdv } from "@/lib/advocacia/contexto";

export const metadata: Metadata = { title: "Novo modelo" };

export default async function PaginaNovoModeloAdv({ params }: PageProps<"/e/[empresaId]/advocacia/modelos/novo">) {
  const { empresaId } = await params;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  return (
    <>
      <CabecalhoPagina
        titulo="Novo modelo"
        descricao="Escreva o texto e use os campos (como {{cliente.qualificacao}}) para o portal preencher sozinho em cada documento."
        voltar={{ href: `/e/${empresaId}/advocacia/modelos`, rotulo: "Modelos" }}
      />
      <EditorModelo empresaId={empresaId} />
    </>
  );
}
