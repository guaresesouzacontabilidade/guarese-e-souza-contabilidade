import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList, Plus } from "lucide-react";
import { CabecalhoPagina, Indicador, Paginacao, urlCom } from "@/components/ui/pagina";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EstadoVazio } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { LojaIndisponivel, NavegacaoLoja } from "@/components/loja/navegacao-loja";
import { obterContextoLoja } from "@/lib/gestao/contexto";
import { SITUACOES_COMPRA, type SituacaoPedidoCompra } from "@/lib/gestao/compras";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";

export const metadata: Metadata = { title: "Pedidos de compra" };

const POR_PAGINA = 50;

/** Loja → Compras: os pedidos de compra (orçamentos dos fornecedores), da aprovação ao recebimento. */
export default async function PaginaCompras({ params, searchParams }: PageProps<"/e/[empresaId]/loja/compras">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoLoja(empresaId);
  if (!ctx.lojaAtiva || ctx.notas) return <LojaIndisponivel empresaId={empresaId} equipe={ctx.equipe} ativa={ctx.lojaAtiva} notas={ctx.notas} />;
  if (!ctx.pode("compras.gerenciar")) notFound();

  const situacao = typeof sp.situacao === "string" && sp.situacao in SITUACOES_COMPRA ? (sp.situacao as SituacaoPedidoCompra) : "";
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const base = `/e/${empresaId}/loja/compras`;

  let q = ctx.supabase
    .from("compras_pedidos")
    .select("id, numero, situacao, data_pedido, previsao_entrega, total, parcelas, fornecedor:contrapartes!compras_pedidos_fornecedor_fk(nome)", { count: "exact" })
    .eq("empresa_id", empresaId)
    .order("numero", { ascending: false })
    .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  if (situacao) q = q.eq("situacao", situacao);
  const [{ data, count }, { data: resumo }] = await Promise.all([
    q,
    ctx.supabase.from("compras_pedidos").select("situacao, total").eq("empresa_id", empresaId).in("situacao", ["aguardando", "aprovado", "recebido_parcial"]),
  ]);
  const linhas = (data ?? []) as unknown as {
    id: string;
    numero: number;
    situacao: SituacaoPedidoCompra;
    data_pedido: string;
    previsao_entrega: string | null;
    total: number;
    parcelas: number;
    fornecedor: { nome: string } | null;
  }[];
  const aguardando = (resumo ?? []).filter((r) => r.situacao === "aguardando");
  const aCaminho = (resumo ?? []).filter((r) => r.situacao !== "aguardando");
  const soma = (l: { total: number }[]) => l.reduce((s, r) => s + Number(r.total), 0);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Araguaina" }).format(new Date());

  return (
    <>
      <CabecalhoPagina
        titulo="Pedidos de compra"
        descricao="Todo pedido (orçamento do fornecedor) entra aqui. Aprovado, vira contas a pagar; quando a mercadoria chega, a nota de compra é ligada ao pedido."
        acoes={
          <Button asChild>
            <Link href={`${base}/novo`}>
              <Plus /> Novo pedido
            </Link>
          </Button>
        }
      />
      <NavegacaoLoja empresaId={empresaId} configurar={ctx.gerente} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Indicador
          rotulo="Aguardando aprovação"
          valor={aguardando.length}
          detalhe={aguardando.length ? formatarMoeda(soma(aguardando)) : "Nada para aprovar"}
          tom={aguardando.length ? "alerta" : "neutro"}
          href={urlCom(base, {}, { situacao: "aguardando" })}
        />
        <Indicador
          rotulo="Aprovados aguardando entrega"
          valor={aCaminho.length}
          detalhe={aCaminho.length ? formatarMoeda(soma(aCaminho)) : "Nenhum a caminho"}
          tom={aCaminho.length ? "info" : "neutro"}
          href={urlCom(base, {}, { situacao: "aprovado" })}
        />
      </div>
      <Card>
        <CardContent className="space-y-4 pt-5">
          <form className="flex flex-wrap items-end gap-2">
            <Select name="situacao" defaultValue={situacao} aria-label="Situação" className="w-full sm:w-64">
              <option value="">Todas as situações</option>
              {Object.entries(SITUACOES_COMPRA).map(([v, s]) => (
                <option key={v} value={v}>
                  {s.rotulo}
                </option>
              ))}
            </Select>
            <Button type="submit" variante="contorno">
              Filtrar
            </Button>
          </form>
          {linhas.length === 0 ? (
            <EstadoVazio
              icone={ClipboardList}
              titulo={situacao ? "Nenhum pedido nesta situação" : "Nenhum pedido de compra ainda"}
              descricao="Lance o orçamento do fornecedor em “Novo pedido”. Dá para começar pela sugestão de compra do estoque."
            />
          ) : (
            <Table>
              <THead>
                <Tr>
                  <Th>Nº</Th>
                  <Th>Fornecedor</Th>
                  <Th>Data</Th>
                  <Th>Entrega</Th>
                  <Th className="text-right">Total</Th>
                  <Th>Situação</Th>
                </Tr>
              </THead>
              <TBody>
                {linhas.map((l) => {
                  const s = SITUACOES_COMPRA[l.situacao];
                  const atrasado = (l.situacao === "aprovado" || l.situacao === "recebido_parcial") && l.previsao_entrega && l.previsao_entrega < hoje;
                  return (
                    <Tr key={l.id} data-testid="linha-pedido-compra">
                      <Td>
                        <Link href={`${base}/${l.id}`} className="font-medium hover:underline">
                          {l.numero}
                        </Link>
                      </Td>
                      <Td>
                        <Link href={`${base}/${l.id}`} className="hover:underline">
                          {l.fornecedor?.nome ?? "—"}
                        </Link>
                      </Td>
                      <Td>{formatarData(l.data_pedido)}</Td>
                      <Td className={atrasado ? "font-medium text-perigo-fg" : undefined}>
                        {l.previsao_entrega ? formatarData(l.previsao_entrega) : "—"}
                        {atrasado ? " (atrasado)" : ""}
                      </Td>
                      <Td className="text-right tabular-nums">
                        {formatarMoeda(l.total)}
                        {l.parcelas > 1 ? <span className="block text-xs text-muted-foreground">{l.parcelas} parcelas</span> : null}
                      </Td>
                      <Td>
                        <Badge variante={s.tom}>{s.rotulo}</Badge>
                      </Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          )}
          <Paginacao
            pagina={pagina}
            totalPaginas={Math.max(1, Math.ceil((count ?? 0) / POR_PAGINA))}
            total={count ?? 0}
            montarHref={(p) => urlCom(base, sp, { pagina: p })}
          />
        </CardContent>
      </Card>
    </>
  );
}
