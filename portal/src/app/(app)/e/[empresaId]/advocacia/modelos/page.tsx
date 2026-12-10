import type { Metadata } from "next";
import Link from "next/link";
import { BookCopy, Plus } from "lucide-react";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { BotaoPersonalizar } from "@/components/advocacia/documentos";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { MODELOS_PRONTOS } from "@/lib/advocacia/modelos";
import { CATEGORIAS_DOCUMENTO } from "@/lib/advocacia/rotulos";

export const metadata: Metadata = { title: "Modelos de documentos" };

export default async function PaginaModelosAdv({ params }: PageProps<"/e/[empresaId]/advocacia/modelos">) {
  const { empresaId } = await params;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const base = `/e/${empresaId}/advocacia`;
  const { data: proprios } = await ctx.supabase.from("adv_modelos").select("id, titulo, descricao, categoria, ativo, base_codigo").eq("empresa_id", empresaId).order("ativo", { ascending: false }).order("titulo");
  const categorias = Object.entries(CATEGORIAS_DOCUMENTO) as [keyof typeof CATEGORIAS_DOCUMENTO, string][];

  return (
    <>
      <CabecalhoPagina
        titulo="Modelos de documentos"
        descricao="Modelos prontos do portal e os do escritório. Personalize um pronto para ter a sua versão, com o texto do seu jeito."
        voltar={{ href: base, rotulo: "Escritório de advocacia" }}
        acoes={
          <Button asChild>
            <Link href={`${base}/modelos/novo`}>
              <Plus /> Novo modelo
            </Link>
          </Button>
        }
      />
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Do escritório</CardTitle>
        </CardHeader>
        <CardContent>
          {proprios?.length ? (
            <ul className="divide-y divide-border text-sm" data-testid="modelos-escritorio">
              {proprios.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <Link href={`${base}/modelos/${m.id}`} className="font-medium text-primary hover:underline">
                      {m.titulo}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {CATEGORIAS_DOCUMENTO[m.categoria as keyof typeof CATEGORIAS_DOCUMENTO] ?? m.categoria}
                      {m.descricao ? ` · ${m.descricao}` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {!m.ativo ? <Badge variante="neutro">Desativado</Badge> : null}
                    {m.ativo ? (
                      <Button asChild variante="contorno" tamanho="sm">
                        <Link href={`${base}/documentos/novo?modelo=proprio:${m.id}`}>Usar</Link>
                      </Button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nenhum modelo próprio ainda. Use &ldquo;Personalizar&rdquo; em um modelo pronto ou crie um do zero.
            </p>
          )}
        </CardContent>
      </Card>
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
        <BookCopy className="size-4" aria-hidden /> Modelos prontos ({MODELOS_PRONTOS.length})
      </h2>
      <div className="space-y-4">
        {categorias.map(([cat, rotulo]) => {
          const lista = MODELOS_PRONTOS.filter((m) => m.categoria === cat);
          if (!lista.length) return null;
          return (
            <Card key={cat}>
              <CardHeader>
                <CardTitle>{rotulo}</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-border text-sm">
                  {lista.map((m) => (
                    <li key={m.codigo} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{m.titulo}</span>
                        <span className="block text-xs text-muted-foreground">{m.descricao}</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <BotaoPersonalizar empresaId={empresaId} codigo={m.codigo} />
                        <Button asChild variante="contorno" tamanho="sm">
                          <Link href={`${base}/documentos/novo?modelo=pronto:${m.codigo}`}>Usar</Link>
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="mt-6 text-xs text-muted-foreground">
        Os modelos prontos são pontos de partida: confira o texto, a legislação e a jurisprudência atuais antes de protocolar. O conteúdo jurídico é responsabilidade do advogado.
      </p>
    </>
  );
}
