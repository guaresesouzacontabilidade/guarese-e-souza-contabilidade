import type { Metadata } from "next";
import Link from "next/link";
import { FilePen, FileText, Gavel, Landmark, Users } from "lucide-react";
import { CabecalhoPagina, Indicador } from "@/components/ui/pagina";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { TIPOS_ANDAMENTO, formatarCnj } from "@/lib/advocacia/rotulos";
import { formatarData } from "@/lib/formatos";

export const metadata: Metadata = { title: "Escritório de advocacia" };

function diasAtras(n: number) {
  return new Date(Date.now() - n * 86_400_000).toISOString();
}

export default async function PaginaAdvocacia({ params }: PageProps<"/e/[empresaId]/advocacia">) {
  const { empresaId } = await params;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const base = `/e/${empresaId}/advocacia`;
  const seteDias = diasAtras(7);
  const [ativos, clientes, rascunhos, { data: documentos }, { data: andamentos }, { data: novidades }] = await Promise.all([
    ctx.supabase.from("adv_processos").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).eq("situacao", "ativo"),
    ctx.supabase.from("adv_clientes").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).eq("ativo", true),
    ctx.supabase.from("adv_documentos").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).eq("status", "rascunho"),
    ctx.supabase
      .from("adv_documentos")
      .select("id, titulo, status, updated_at, cliente:adv_clientes(nome)")
      .eq("empresa_id", empresaId)
      .order("updated_at", { ascending: false })
      .limit(6),
    ctx.supabase
      .from("adv_andamentos")
      .select("id, data, tipo, descricao, origem, processo:adv_processos(id, numero, titulo)")
      .eq("empresa_id", empresaId)
      .order("data", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(6),
    // Movimentações que o DataJud trouxe nos últimos 7 dias (o tribunal publica com atraso)
    ctx.supabase
      .from("adv_andamentos")
      .select("id, data, tipo, descricao, processo:adv_processos(id, numero, titulo)")
      .eq("empresa_id", empresaId)
      .eq("origem", "tribunal")
      .gte("created_at", seteDias)
      .order("created_at", { ascending: false })
      .order("data", { ascending: false })
      .limit(8),
  ]);

  return (
    <>
      <CabecalhoPagina
        titulo="Escritório de advocacia"
        descricao={`Olá, ${ctx.advogado.nome}. ${ctx.advogado.ve_todos ? "Você vê todos os processos do escritório." : "Você vê os processos em que atua."}`}
        acoes={
          <Button asChild>
            <Link href={`${base}/documentos/novo`}>
              <FilePen /> Novo documento
            </Link>
          </Button>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Indicador rotulo="Processos ativos" valor={ativos.count ?? 0} icone={Gavel} href={`${base}/processos`} />
        <Indicador rotulo="Clientes" valor={clientes.count ?? 0} icone={Users} href={`${base}/clientes`} />
        <Indicador rotulo="Documentos em rascunho" valor={rascunhos.count ?? 0} icone={FileText} tom={rascunhos.count ? "alerta" : "neutro"} href={`${base}/documentos?situacao=rascunho`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {novidades?.length ? (
          <Card className="lg:col-span-2" data-testid="novidades-tribunal">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Landmark className="size-4" aria-hidden /> Novidades do tribunal
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-border text-sm">
                {novidades.map((a) => {
                  const p = a.processo as unknown as { id: string; numero: string | null; titulo: string } | null;
                  return (
                    <li key={a.id} className="py-2">
                      <p className="text-xs text-muted-foreground">
                        {formatarData(a.data)} · {TIPOS_ANDAMENTO[a.tipo as keyof typeof TIPOS_ANDAMENTO] ?? a.tipo}
                        {p ? ` · ${p.titulo}` : ""}
                      </p>
                      {p ? (
                        <Link href={`${base}/processos/${p.id}`} className="font-medium text-primary hover:underline">
                          {p.numero ? formatarCnj(p.numero) : p.titulo}
                        </Link>
                      ) : null}
                      <p className="line-clamp-2">{a.descricao}</p>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">Movimentações públicas que o DataJud (CNJ) trouxe nos últimos 7 dias. Confira os prazos no diário oficial.</p>
            </CardContent>
          </Card>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle>Documentos recentes</CardTitle>
          </CardHeader>
          <CardContent>
            {documentos?.length ? (
              <ul className="divide-y divide-border text-sm">
                {documentos.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                    <Link href={`${base}/documentos/${d.id}`} className="min-w-0 truncate font-medium text-primary hover:underline">
                      {d.titulo}
                    </Link>
                    <Badge variante={d.status === "final" ? "sucesso" : "alerta"}>{d.status === "final" ? "Final" : "Rascunho"}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nenhum documento ainda.{" "}
                <Link href={`${base}/documentos/novo`} className="text-primary underline">
                  Fazer o primeiro
                </Link>
                .
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Últimos andamentos</CardTitle>
          </CardHeader>
          <CardContent>
            {andamentos?.length ? (
              <ul className="divide-y divide-border text-sm">
                {andamentos.map((a) => {
                  const p = a.processo as unknown as { id: string; numero: string | null; titulo: string } | null;
                  return (
                    <li key={a.id} className="py-2">
                      <p className="text-xs text-muted-foreground">
                        {formatarData(a.data)} · {TIPOS_ANDAMENTO[a.tipo as keyof typeof TIPOS_ANDAMENTO] ?? a.tipo}
                        {a.origem === "tribunal" ? (
                          <Badge variante="info" className="ml-2 align-middle">
                            do tribunal
                          </Badge>
                        ) : null}
                      </p>
                      {p ? (
                        <Link href={`${base}/processos/${p.id}`} className="font-medium text-primary hover:underline">
                          {p.numero ? formatarCnj(p.numero) : p.titulo}
                        </Link>
                      ) : null}
                      <p className="line-clamp-2">{a.descricao}</p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Os andamentos registrados nos processos aparecem aqui.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
