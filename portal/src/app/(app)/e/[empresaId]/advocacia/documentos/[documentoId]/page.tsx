import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { EditorDocumento } from "@/components/advocacia/documentos";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { CATEGORIAS_DOCUMENTO, formatarCnj } from "@/lib/advocacia/rotulos";

export const metadata: Metadata = { title: "Documento" };

export default async function PaginaDocumentoAdv({ params }: PageProps<"/e/[empresaId]/advocacia/documentos/[documentoId]">) {
  const { empresaId, documentoId } = await params;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const base = `/e/${empresaId}/advocacia`;
  const { data: d } = await ctx.supabase
    .from("adv_documentos")
    .select("id, titulo, conteudo, status, versao, categoria, criado_por, cliente:adv_clientes(id, nome), processo:adv_processos(id, numero, titulo)")
    .eq("id", documentoId)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (!d) notFound();
  const { data: versoes } = await ctx.supabase
    .from("adv_documento_versoes")
    .select("id, versao, autor_nome, created_at")
    .eq("documento_id", documentoId)
    .order("versao", { ascending: false })
    .limit(100);
  const cliente = d.cliente as unknown as { id: string; nome: string } | null;
  const processo = d.processo as unknown as { id: string; numero: string | null; titulo: string } | null;

  return (
    <>
      <CabecalhoPagina
        titulo={d.titulo}
        descricao={
          <>
            {CATEGORIAS_DOCUMENTO[d.categoria as keyof typeof CATEGORIAS_DOCUMENTO] ?? d.categoria}
            {cliente ? (
              <>
                {" · "}
                <Link href={`${base}/clientes/${cliente.id}`} className="text-primary hover:underline">
                  {cliente.nome}
                </Link>
              </>
            ) : null}
            {processo ? (
              <>
                {" · "}
                <Link href={`${base}/processos/${processo.id}`} className="text-primary hover:underline">
                  {processo.numero ? formatarCnj(processo.numero) : processo.titulo}
                </Link>
              </>
            ) : null}
          </>
        }
        voltar={{ href: processo ? `${base}/processos/${processo.id}` : `${base}/documentos`, rotulo: processo ? "Processo" : "Documentos" }}
      />
      <EditorDocumento
        empresaId={empresaId}
        documento={{ id: d.id, titulo: d.titulo, conteudo: d.conteudo, status: d.status, versao: d.versao }}
        versoes={versoes ?? []}
        podeApagar={d.status === "rascunho" && (d.criado_por === ctx.sessao.usuarioId || ctx.advogado.ve_todos)}
      />
    </>
  );
}
