import type { Metadata } from "next";
import Link from "next/link";
import { FilePen, FileText } from "lucide-react";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/form";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { CampoBusca } from "@/components/ui/campo-busca";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { CATEGORIAS_DOCUMENTO, formatarCnj } from "@/lib/advocacia/rotulos";
import { aplicarBusca } from "@/lib/busca";
import { formatarDataHora } from "@/lib/formatos";

export const metadata: Metadata = { title: "Documentos do escritório" };

export default async function PaginaDocumentosAdv({ params, searchParams }: PageProps<"/e/[empresaId]/advocacia/documentos">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const base = `/e/${empresaId}/advocacia`;
  const busca = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const situacao = sp.situacao === "rascunho" || sp.situacao === "final" ? sp.situacao : "";
  const categoria = typeof sp.categoria === "string" && Object.hasOwn(CATEGORIAS_DOCUMENTO, sp.categoria) ? sp.categoria : "";
  let q = ctx.supabase
    .from("adv_documentos")
    .select("id, titulo, categoria, status, versao, updated_at, cliente:adv_clientes(id, nome), processo:adv_processos(id, numero, titulo)")
    .eq("empresa_id", empresaId)
    .order("updated_at", { ascending: false })
    .limit(300);
  if (situacao) q = q.eq("status", situacao);
  if (categoria) q = q.eq("categoria", categoria);
  q = aplicarBusca(q, busca);
  const { data: documentos } = await q;

  return (
    <>
      <CabecalhoPagina
        titulo="Documentos"
        descricao="Procurações, contratos, petições e recursos feitos a partir dos modelos, com histórico de versões."
        voltar={{ href: base, rotulo: "Escritório de advocacia" }}
        acoes={
          <Button asChild>
            <Link href={`${base}/documentos/novo`}>
              <FilePen /> Novo documento
            </Link>
          </Button>
        }
      />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <CampoBusca defaultValue={busca} placeholder="Título do documento" rotulo="Buscar documento" className="flex-1" />
        <Select name="situacao" defaultValue={situacao} aria-label="Situação" className="w-auto">
          <option value="">Rascunhos e finais</option>
          <option value="rascunho">Só rascunhos</option>
          <option value="final">Só finais</option>
        </Select>
        <Select name="categoria" defaultValue={categoria} aria-label="Tipo" className="w-auto">
          <option value="">Todos os tipos</option>
          {Object.entries(CATEGORIAS_DOCUMENTO).map(([v, r]) => (
            <option key={v} value={v}>
              {r}
            </option>
          ))}
        </Select>
        <Button type="submit" variante="contorno">
          Filtrar
        </Button>
      </form>
      {documentos?.length ? (
        <Card>
          <CardContent className="p-0">
            <Table>
              <THead>
                <Tr>
                  <Th>Documento</Th>
                  <Th className="hidden md:table-cell">Cliente e processo</Th>
                  <Th className="hidden sm:table-cell">Atualizado</Th>
                  <Th>Situação</Th>
                </Tr>
              </THead>
              <TBody>
                {documentos.map((d) => {
                  const cliente = d.cliente as unknown as { id: string; nome: string } | null;
                  const processo = d.processo as unknown as { id: string; numero: string | null; titulo: string } | null;
                  return (
                    <Tr key={d.id}>
                      <Td>
                        <Link href={`${base}/documentos/${d.id}`} className="font-medium text-primary hover:underline" data-testid="link-documento">
                          {d.titulo}
                        </Link>
                        <span className="block text-xs text-muted-foreground">
                          {CATEGORIAS_DOCUMENTO[d.categoria as keyof typeof CATEGORIAS_DOCUMENTO] ?? d.categoria} · versão {d.versao}
                        </span>
                      </Td>
                      <Td className="hidden md:table-cell">
                        {cliente?.nome ?? "—"}
                        {processo ? <span className="block text-xs text-muted-foreground">{processo.numero ? formatarCnj(processo.numero) : processo.titulo}</span> : null}
                      </Td>
                      <Td className="hidden text-sm text-muted-foreground sm:table-cell">{formatarDataHora(d.updated_at)}</Td>
                      <Td>
                        <Badge variante={d.status === "final" ? "sucesso" : "alerta"}>{d.status === "final" ? "Final" : "Rascunho"}</Badge>
                      </Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        <EstadoVazio
          icone={FileText}
          titulo={busca || situacao || categoria ? "Nenhum documento com esses filtros" : "Nenhum documento ainda"}
          descricao="Escolha um modelo, o cliente e o processo: o texto sai preenchido com a qualificação de todos."
          acao={
            <Button asChild>
              <Link href={`${base}/documentos/novo`}>
                <FilePen /> Novo documento
              </Link>
            </Button>
          }
        />
      )}
    </>
  );
}
