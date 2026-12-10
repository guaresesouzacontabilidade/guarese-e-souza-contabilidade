import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FilePen } from "lucide-react";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { DialogoCliente, DialogoProcesso, type ClienteForm } from "@/components/advocacia/cadastros";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { qualificacao, type PessoaDoc } from "@/lib/advocacia/preencher";
import { SITUACOES, formatarCnj, formatarOab } from "@/lib/advocacia/rotulos";
import { formatarData } from "@/lib/formatos";

export const metadata: Metadata = { title: "Cliente do escritório" };

export default async function PaginaClienteAdv({ params }: PageProps<"/e/[empresaId]/advocacia/clientes/[clienteId]">) {
  const { empresaId, clienteId } = await params;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const base = `/e/${empresaId}/advocacia`;
  const { data: c } = await ctx.supabase.from("adv_clientes").select("*").eq("id", clienteId).eq("empresa_id", empresaId).maybeSingle();
  if (!c) notFound();
  const [{ data: processos }, { data: documentos }, { data: advogados }] = await Promise.all([
    ctx.supabase.from("adv_processos").select("id, numero, titulo, situacao, updated_at").eq("cliente_id", clienteId).order("updated_at", { ascending: false }),
    ctx.supabase.from("adv_documentos").select("id, titulo, status, updated_at").eq("cliente_id", clienteId).order("updated_at", { ascending: false }).limit(50),
    ctx.supabase.from("adv_advogados").select("id, nome, oab_numero, oab_uf").eq("empresa_id", empresaId).eq("ativo", true).order("nome"),
  ]);
  const opcoesAdv = (advogados ?? []).map((a) => ({ id: a.id, rotulo: `${a.nome}${a.oab_numero ? ` (${formatarOab(a.oab_numero, a.oab_uf)})` : ""}` }));

  return (
    <>
      <CabecalhoPagina
        titulo={c.nome}
        descricao={c.tipo_pessoa === "PJ" ? "Pessoa jurídica" : "Pessoa física"}
        voltar={{ href: `${base}/clientes`, rotulo: "Clientes" }}
        acoes={
          <>
            <DialogoCliente empresaId={empresaId} cliente={c as ClienteForm} />
            <Button asChild>
              <Link href={`${base}/documentos/novo?cliente=${c.id}`}>
                <FilePen /> Novo documento
              </Link>
            </Button>
          </>
        }
      />
      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Qualificação (como sai nos documentos)</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-relaxed" data-testid="qualificacao-cliente">
            {qualificacao(c as unknown as PessoaDoc, "do cliente")}
          </p>
          {!c.consentimento_em ? <p className="mt-2 text-xs text-alerta">Ciência sobre o tratamento dos dados (LGPD) ainda não registrada.</p> : null}
        </CardContent>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Processos</CardTitle>
            <DialogoProcesso empresaId={empresaId} clientes={[{ id: c.id, rotulo: c.nome }]} advogados={opcoesAdv} clienteFixo={c.id} />
          </CardHeader>
          <CardContent>
            {processos?.length ? (
              <ul className="divide-y divide-border text-sm">
                {processos.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                    <Link href={`${base}/processos/${p.id}`} className="min-w-0 font-medium text-primary hover:underline">
                      {p.numero ? formatarCnj(p.numero) : p.titulo}
                      {p.numero ? <span className="block text-xs font-normal text-muted-foreground">{p.titulo}</span> : null}
                    </Link>
                    <Badge variante={p.situacao === "ativo" ? "info" : "neutro"}>{SITUACOES[p.situacao as keyof typeof SITUACOES] ?? p.situacao}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nenhum processo que você possa ver.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Documentos</CardTitle>
          </CardHeader>
          <CardContent>
            {documentos?.length ? (
              <ul className="divide-y divide-border text-sm">
                {documentos.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                    <Link href={`${base}/documentos/${d.id}`} className="min-w-0 truncate font-medium text-primary hover:underline">
                      {d.titulo}
                    </Link>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatarData(d.updated_at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nenhum documento ainda.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
