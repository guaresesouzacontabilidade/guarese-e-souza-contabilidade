import type { Metadata } from "next";
import Link from "next/link";
import { FileDown, FileSpreadsheet, FileText, NotebookPen, Receipt, ShoppingCart, Wallet } from "lucide-react";
import { CabecalhoPagina, Indicador, Paginacao, urlCom } from "@/components/ui/pagina";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EstadoVazio } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/form";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { LojaIndisponivel, NavegacaoLoja } from "@/components/loja/navegacao-loja";
import { hojeLocal, obterContextoLoja } from "@/lib/gestao/contexto";
import { FORMAS_PAGAMENTO, ORDEM_FORMAS } from "@/lib/gestao/rotulos";
import { consultaPeriodo, consultaVendas, lerFiltroVendas, pagamentosDaVenda, parametrosDoFiltro, SITUACOES_VENDA as SITUACOES, totaisPorForma } from "@/lib/gestao/vendas-lista";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";
import { CampoBusca } from "@/components/ui/campo-busca";

export const metadata: Metadata = { title: "Vendas e orçamentos" };

const POR_PAGINA = 50;

export default async function PaginaVendas({ params, searchParams }: PageProps<"/e/[empresaId]/loja/vendas">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoLoja(empresaId);
  if (!ctx.vende) return <LojaIndisponivel empresaId={empresaId} equipe={ctx.equipe} ativa={ctx.lojaAtiva} notas={ctx.notas} />;

  const filtro = lerFiltroVendas(sp, hojeLocal());
  const { tipo, inicio, fim, status, busca, forma } = filtro;
  const pagina = Math.max(1, Number(sp.pagina) || 1);

  const [{ data: vendas, count }, { data: periodo }] = await Promise.all([
    consultaVendas(ctx.supabase, empresaId, filtro).range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
    tipo === "venda"
      ? consultaPeriodo(ctx.supabase, empresaId, filtro)
      : Promise.resolve({ data: [] as { total: number; venda_pagamentos: { forma: string; valor: number }[] }[] }),
  ]);
  const totalPeriodo = (periodo ?? []).reduce((s, v) => s.plus(dec(v.total)), dec(0));
  const prazo = (periodo ?? []).flatMap((v) => v.venda_pagamentos).filter((p) => p.forma === "a_prazo").reduce((s, p) => s.plus(dec(p.valor)), dec(0));
  const qtd = (periodo ?? []).length;
  const porForma = totaisPorForma(periodo ?? [], forma);
  const base = `/e/${empresaId}/loja/vendas`;
  const arquivo = (formato: "xlsx" | "pdf") => urlCom("/api/loja/vendas", {}, { empresa: empresaId, formato, ...parametrosDoFiltro(filtro) });

  return (
    <>
      <CabecalhoPagina
        titulo="Vendas e orçamentos"
        descricao="Todas as vendas do caixa e os orçamentos feitos para os clientes."
        acoes={
          <>
            <Button asChild variante="contorno">
              <Link href={`/e/${empresaId}/loja/orcamento`}>
                <NotebookPen /> Novo orçamento
              </Link>
            </Button>
            <Button asChild>
              <Link href={`/e/${empresaId}/loja/vender`}>
                <ShoppingCart /> Nova venda
              </Link>
            </Button>
          </>
        }
      />
      <NavegacaoLoja empresaId={empresaId} configurar={ctx.gerente || ctx.equipe} />
      <div className="mb-4 flex gap-2">
        <Button asChild variante={tipo === "venda" ? "secundario" : "fantasma"} tamanho="sm">
          <Link href={urlCom(base, {}, { de: inicio, ate: fim })}>Vendas</Link>
        </Button>
        <Button asChild variante={tipo === "orcamento" ? "secundario" : "fantasma"} tamanho="sm">
          <Link href={urlCom(base, {}, { tipo: "orcamento", de: inicio, ate: fim })}>Orçamentos</Link>
        </Button>
      </div>
      {tipo === "venda" ? (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Indicador rotulo="Vendido no período" valor={formatarMoeda(totalPeriodo)} detalhe={`${qtd} venda(s) concluída(s)`} icone={Receipt} />
          <Indicador rotulo="Média por venda" valor={formatarMoeda(qtd ? totalPeriodo.div(qtd) : 0)} icone={ShoppingCart} tom="info" />
          <Indicador rotulo="Vendido a prazo" valor={formatarMoeda(prazo)} detalhe="em contas a receber" icone={Wallet} tom="alerta" />
          <Indicador rotulo="À vista" valor={formatarMoeda(totalPeriodo.minus(prazo))} detalhe="dinheiro, PIX e cartão" icone={FileText} tom="sucesso" />
        </div>
      ) : null}
      {tipo === "venda" && porForma.length ? (
        <nav aria-label="Vendido por forma de pagamento" className="mb-4 flex flex-wrap gap-2" data-testid="vendas-por-forma">
          {porForma.map((f) => {
            const ativa = f.forma === forma;
            return (
              <Link
                key={f.forma}
                href={urlCom(base, sp, { forma: ativa ? null : f.forma, pagina: null })}
                aria-current={ativa ? "true" : undefined}
                className={`rounded-xl border px-3 py-2 text-sm transition-colors ${ativa ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-muted"}`}
              >
                <span className="block text-xs text-muted-foreground">{FORMAS_PAGAMENTO[f.forma]}</span>
                <span className="font-semibold numero">{formatarMoeda(f.valor)}</span>
                <span className="ml-1 text-xs text-muted-foreground">({f.vendas})</span>
              </Link>
            );
          })}
        </nav>
      ) : null}
      <Card>
        <CardContent className="space-y-4 pt-5">
          <form className="flex flex-wrap items-end gap-2" action={base}>
            {tipo === "orcamento" ? <input type="hidden" name="tipo" value="orcamento" /> : null}
            <label className="text-xs text-muted-foreground">
              De
              <Input type="date" name="de" defaultValue={inicio} className="mt-1 w-40" />
            </label>
            <label className="text-xs text-muted-foreground">
              Até
              <Input type="date" name="ate" defaultValue={fim} className="mt-1 w-40" />
            </label>
            <Select name="status" defaultValue={status} className="w-44" aria-label="Situação">
              <option value="">Todas as situações</option>
              {(tipo === "venda" ? ["concluida", "cancelada"] : ["aberto", "convertido", "cancelada"]).map((s) => (
                <option key={s} value={s}>
                  {SITUACOES[s].rotulo}
                </option>
              ))}
            </Select>
            {tipo === "venda" ? (
              <Select name="forma" defaultValue={forma ?? ""} className="w-48" aria-label="Forma de pagamento">
                <option value="">Todas as formas de pagamento</option>
                {ORDEM_FORMAS.map((f) => (
                  <option key={f} value={f}>
                    {FORMAS_PAGAMENTO[f]}
                  </option>
                ))}
              </Select>
            ) : null}
            <CampoBusca defaultValue={busca} placeholder="Número, cliente, CPF ou telefone" rotulo="Buscar venda" className="w-full sm:w-64" />
            <Button type="submit" variante="secundario">
              Filtrar
            </Button>
            {(vendas ?? []).length ? (
              <div className="flex gap-2 sm:ml-auto">
                <Button asChild variante="contorno">
                  <a href={arquivo("xlsx")} download>
                    <FileSpreadsheet /> Baixar Excel
                  </a>
                </Button>
                <Button asChild variante="contorno">
                  <a href={arquivo("pdf")} download>
                    <FileDown /> Baixar PDF
                  </a>
                </Button>
              </div>
            ) : null}
          </form>
          {(vendas ?? []).length ? (
            <>
              <Table>
                <THead>
                  <tr>
                    <Th>Nº</Th>
                    <Th>Data</Th>
                    <Th>Cliente</Th>
                    <Th>{tipo === "venda" ? "Pagamento" : "Validade"}</Th>
                    <Th>Situação</Th>
                    <Th className="text-right">Total</Th>
                  </tr>
                </THead>
                <TBody>
                  {(vendas ?? []).map((v) => {
                    const sit = SITUACOES[v.status];
                    return (
                      <Tr key={v.id}>
                        <Td className="font-semibold">
                          <Link href={`${base}/${v.id}`} className="hover:underline">
                            {v.numero}
                          </Link>
                        </Td>
                        <Td className="numero">{formatarData(v.data)}</Td>
                        <Td>
                          {v.cliente_nome ?? "Consumidor"}
                          {v.origem === "site" ? (
                            <Badge variante="info" className="ml-2">
                              Site
                            </Badge>
                          ) : null}
                        </Td>
                        <Td className="text-xs">
                          {tipo === "venda"
                            ? pagamentosDaVenda(v.venda_pagamentos)
                            : formatarData(v.validade)}
                        </Td>
                        <Td>
                          <Badge variante={sit?.variante}>{sit?.rotulo ?? v.status}</Badge>
                          {v.nfe_emissao_id ? (
                            <Badge variante="info" className="ml-1">
                              NF-e
                            </Badge>
                          ) : null}
                        </Td>
                        <Td className="text-right font-medium numero">{formatarMoeda(v.total)}</Td>
                      </Tr>
                    );
                  })}
                </TBody>
              </Table>
              <Paginacao pagina={pagina} totalPaginas={Math.ceil((count ?? 0) / POR_PAGINA)} total={count ?? 0} montarHref={(p) => urlCom(base, sp, { pagina: p })} />
            </>
          ) : (
            <EstadoVazio icone={tipo === "venda" ? Receipt : FileText} titulo={tipo === "venda" ? "Nenhuma venda no período" : "Nenhum orçamento no período"} />
          )}
        </CardContent>
      </Card>
    </>
  );
}
