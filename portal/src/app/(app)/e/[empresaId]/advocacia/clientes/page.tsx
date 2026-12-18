import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { CampoBusca } from "@/components/ui/campo-busca";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { DialogoCliente } from "@/components/advocacia/cadastros";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { aplicarBusca } from "@/lib/busca";
import { formatarDocumento, formatarTelefone } from "@/lib/formatos";

export const metadata: Metadata = { title: "Clientes do escritório" };

export default async function PaginaClientesAdv({ params, searchParams }: PageProps<"/e/[empresaId]/advocacia/clientes">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const base = `/e/${empresaId}/advocacia`;
  const busca = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const inativos = sp.inativos === "1";
  let q = ctx.supabase
    .from("adv_clientes")
    .select("id, nome, tipo_pessoa, documento, telefone, email, consentimento_em")
    .eq("empresa_id", empresaId)
    .eq("ativo", !inativos)
    .order("nome")
    .limit(300);
  q = aplicarBusca(q, busca);
  const [{ data: clientes }, { data: processos }] = await Promise.all([
    q,
    ctx.supabase.from("adv_processos").select("cliente_id").eq("empresa_id", empresaId).eq("situacao", "ativo").limit(5000),
  ]);
  const qtd = new Map<string, number>();
  for (const p of processos ?? []) qtd.set(p.cliente_id, (qtd.get(p.cliente_id) ?? 0) + 1);

  return (
    <>
      <CabecalhoPagina
        titulo="Clientes"
        descricao="Cadastro com a qualificação completa, que sai sozinha nas procurações, contratos e petições."
        voltar={{ href: base, rotulo: "Escritório de advocacia" }}
        acoes={<DialogoCliente empresaId={empresaId} />}
      />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <CampoBusca defaultValue={busca} placeholder="Nome, CPF/CNPJ, telefone ou e-mail" rotulo="Buscar cliente" className="flex-1" />
        {inativos ? <input type="hidden" name="inativos" value="1" /> : null}
        <Button type="submit" variante="contorno">
          Buscar
        </Button>
        <Button asChild variante="fantasma">
          <Link href={inativos ? `${base}/clientes` : `${base}/clientes?inativos=1`}>{inativos ? "Ver ativos" : "Ver inativos"}</Link>
        </Button>
      </form>
      {clientes?.length ? (
        <Card>
          <CardContent className="p-0">
            <Table>
              <THead>
                <Tr>
                  <Th>Cliente</Th>
                  <Th className="hidden sm:table-cell">CPF/CNPJ</Th>
                  <Th className="hidden md:table-cell">Contato</Th>
                  <Th>Processos ativos</Th>
                </Tr>
              </THead>
              <TBody>
                {clientes.map((c) => (
                  <Tr key={c.id}>
                    <Td>
                      <Link href={`${base}/clientes/${c.id}`} className="font-medium text-primary hover:underline">
                        {c.nome}
                      </Link>
                      {c.tipo_pessoa === "PJ" ? <Badge className="ml-2">PJ</Badge> : null}
                      {!c.consentimento_em ? <span className="block text-xs text-muted-foreground">Sem ciência da LGPD registrada</span> : null}
                    </Td>
                    <Td className="hidden sm:table-cell">{c.documento ? formatarDocumento(c.documento) : "—"}</Td>
                    <Td className="hidden md:table-cell">{c.telefone ? formatarTelefone(c.telefone) : (c.email ?? "—")}</Td>
                    <Td>{qtd.get(c.id) ?? 0}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        <EstadoVazio icone={Users} titulo={busca ? "Nenhum cliente encontrado" : "Nenhum cliente cadastrado"} descricao="Cadastre o cliente para abrir processos e fazer documentos." acao={<DialogoCliente empresaId={empresaId} />} />
      )}
    </>
  );
}
