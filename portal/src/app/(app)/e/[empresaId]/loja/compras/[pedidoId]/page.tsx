import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageCircle, Pencil, Printer } from "lucide-react";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alerta } from "@/components/ui/feedback";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { LojaIndisponivel } from "@/components/loja/navegacao-loja";
import {
  CancelarPedidoCompra,
  DecidirPedidoCompra,
  ReceberNotaPedido,
  type ItemParaReceber,
  type NotaParaLigar,
} from "@/components/loja/pedido-compra-acoes";
import { obterContextoLoja } from "@/lib/gestao/contexto";
import {
  faltaReceber,
  resumoMedidas,
  SITUACOES_COMPRA,
  textoMedidas,
  textoPedidoWhatsApp,
  totaisMedidas,
  type MedidaPedido,
  type SituacaoPedidoCompra,
} from "@/lib/gestao/compras";
import { linkWhatsApp } from "@/lib/os/rotulos";
import { formatarQuantidade } from "@/lib/gestao/rotulos";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData, formatarDataHora } from "@/lib/formatos";

export const metadata: Metadata = { title: "Pedido de compra" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SITUACAO_CONTA: Record<string, string> = { aberto: "Em aberto", parcial: "Pago em parte", quitado: "Pago", cancelado: "Cancelada", renegociado: "Renegociada" };

/** O pedido de compra: itens, aprovação, contas a pagar e as notas recebidas. */
export default async function PaginaPedidoCompra({ params }: PageProps<"/e/[empresaId]/loja/compras/[pedidoId]">) {
  const { empresaId, pedidoId } = await params;
  if (!UUID.test(pedidoId)) notFound();
  const ctx = await obterContextoLoja(empresaId);
  if (!ctx.lojaAtiva || ctx.notas) return <LojaIndisponivel empresaId={empresaId} equipe={ctx.equipe} ativa={ctx.lojaAtiva} notas={ctx.notas} />;
  if (!ctx.pode("compras.gerenciar")) notFound();

  const { data: ped } = await ctx.supabase
    .from("compras_pedidos")
    .select(
      "*, fornecedor:contrapartes!compras_pedidos_fornecedor_fk(nome, documento, telefone, contato), criador:perfis!compras_pedidos_criado_por_fkey(nome), aprovador:perfis!compras_pedidos_aprovado_por_fkey(nome)",
    )
    .eq("id", pedidoId)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (!ped) notFound();
  const situacao = ped.situacao as SituacaoPedidoCompra;
  const recebendo = situacao === "aprovado" || situacao === "recebido_parcial";
  const [{ data: itens }, { data: recebimentos }, { data: contas }, { data: empresa }, notasRes] = await Promise.all([
    ctx.supabase.from("compras_pedido_itens").select("id, produto_id, descricao, unidade, quantidade, preco_unitario, total, quantidade_recebida, medidas, espessura_cm, largura_cm").eq("pedido_id", pedidoId).order("ordem"),
    ctx.supabase.from("compras_recebimentos").select("id, nota_numero, nota_valor, created_at, documento_fiscal_id").eq("pedido_id", pedidoId).order("created_at"),
    ctx.supabase.rpc("compras_pedido_contas", { p_pedido_id: pedidoId }),
    ctx.supabase.from("empresas").select("razao_social, nome_fantasia").eq("id", empresaId).maybeSingle(),
    recebendo ? ctx.supabase.rpc("compras_notas_do_fornecedor", { p_pedido_id: pedidoId }) : Promise.resolve({ data: [] }),
  ]);
  const fornecedor = ped.fornecedor as { nome: string; documento: string | null; telefone: string | null; contato: string | null } | null;
  const criador = (ped.criador as { nome: string | null } | null)?.nome ?? null;
  const aprovador = (ped.aprovador as { nome: string | null } | null)?.nome ?? null;
  const s = SITUACOES_COMPRA[situacao];
  const base = `/e/${empresaId}/loja/compras`;
  const listaItens = (itens ?? []).map((i) => {
    const medidas = Array.isArray(i.medidas) ? (i.medidas as unknown as MedidaPedido[]).map((m) => ({ comprimento_m: Number(m.comprimento_m), pecas: Number(m.pecas) })) : null;
    const esp = i.espessura_cm ? Number(i.espessura_cm) : null;
    const lar = i.largura_cm ? Number(i.largura_cm) : null;
    return {
      ...i,
      medidasTexto: medidas?.length ? textoMedidas(medidas) : null,
      medidasResumo: medidas?.length ? `${resumoMedidas(totaisMedidas(medidas, esp, lar))}${esp && lar ? ` · bitola ${esp.toLocaleString("pt-BR")}×${lar.toLocaleString("pt-BR")} cm` : ""}` : null,
    };
  });
  const aprova = ctx.pode("compras.aprovar");
  const zap = linkWhatsApp(
    fornecedor?.telefone,
    textoPedidoWhatsApp({
      empresa: empresa?.nome_fantasia ?? empresa?.razao_social ?? "",
      numero: ped.numero,
      fornecedor: fornecedor?.nome ?? "",
      itens: listaItens.map((i) => ({ ...i, medidas: i.medidasTexto })),
      total: ped.total,
      previsao_entrega: ped.previsao_entrega,
      parcelas: ped.parcelas,
      observacao: ped.observacao,
    }),
  );
  const notas: NotaParaLigar[] = ((notasRes.data ?? []) as {
    documento_fiscal_id: string | null;
    nota_pdf_id: string | null;
    numero: string | null;
    data_emissao: string | null;
    valor_total: number | null;
    no_estoque: boolean;
    produtos: Record<string, number> | null;
  }[]).map((n) => ({
    chave: n.documento_fiscal_id ?? n.nota_pdf_id ?? "",
    documento_fiscal_id: n.documento_fiscal_id,
    nota_pdf_id: n.nota_pdf_id,
    numero: n.numero,
    data_emissao: n.data_emissao,
    valor_total: Number(n.valor_total ?? 0),
    no_estoque: n.no_estoque,
    produtos: n.produtos ?? {},
  }));
  const paraReceber: ItemParaReceber[] = listaItens
    .map((i) => ({ id: i.id, produto_id: i.produto_id, descricao: i.descricao, unidade: i.unidade, falta: faltaReceber(i).toString() }))
    .filter((i) => Number(i.falta) > 0);
  const contasAtivas = (contas ?? []).filter((c) => c.situacao !== "cancelado");
  const contasCanceladas = (contas ?? []).filter((c) => c.situacao === "cancelado");

  return (
    <>
      <CabecalhoPagina
        titulo={`Pedido de compra nº ${ped.numero}`}
        descricao={fornecedor?.nome}
        voltar={{ href: base, rotulo: "Pedidos de compra" }}
        acoes={
          <>
            <Button asChild variante="contorno">
              <a href={`/impressao/compra/${pedidoId}`} target="_blank" rel="noopener">
                <Printer /> Imprimir
              </a>
            </Button>
            {zap ? (
              <Button asChild variante="contorno">
                <a href={zap} target="_blank" rel="noopener noreferrer">
                  <MessageCircle /> Mandar ao fornecedor
                </a>
              </Button>
            ) : null}
            {situacao === "aguardando" || situacao === "reprovado" ? (
              <Button asChild variante="contorno">
                <Link href={`${base}/${pedidoId}/editar`}>
                  <Pencil /> Alterar
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Badge variante={s.tom} data-testid="situacao-pedido">
          {s.rotulo}
        </Badge>
        <span className="text-sm text-muted-foreground">
          Lançado em {formatarData(ped.data_pedido)}
          {criador ? ` por ${criador}` : ""}
          {ped.aprovado_em && (situacao !== "reprovado" && situacao !== "aguardando") ? ` · aprovado por ${aprovador ?? "—"} em ${formatarDataHora(ped.aprovado_em)}` : ""}
        </span>
      </div>

      {situacao === "aguardando" ? (
        <Alerta tom="alerta" titulo="Aguardando aprovação" className="mb-4" acao={aprova ? <DecidirPedidoCompra empresaId={empresaId} pedidoId={pedidoId} total={Number(ped.total)} parcelas={ped.parcelas} /> : undefined}>
          {aprova
            ? "Aprovado, o pedido vira contas a pagar ao fornecedor."
            : "Quem aprova os pedidos de compra recebeu o aviso no sino. Ainda dá para alterar."}
        </Alerta>
      ) : null}
      {situacao === "reprovado" ? (
        <Alerta tom="perigo" titulo={`Reprovado${aprovador ? ` por ${aprovador}` : ""}`} className="mb-4">
          {ped.decisao_motivo ?? "Sem motivo informado."} Use “Alterar” para ajustar e mandar de novo para aprovação.
        </Alerta>
      ) : null}
      {situacao === "cancelado" ? (
        <Alerta tom="info" titulo="Pedido cancelado" className="mb-4">
          {ped.decisao_motivo}
        </Alerta>
      ) : null}
      {recebendo ? (
        <Alerta
          tom="info"
          titulo={situacao === "aprovado" ? "Aguardando a mercadoria" : "Falta chegar parte da mercadoria"}
          className="mb-4"
          acao={<ReceberNotaPedido empresaId={empresaId} pedidoId={pedidoId} notas={notas} itens={paraReceber} entradaHref={`/e/${empresaId}/loja/produtos/entrada-nota`} />}
        >
          Quando chegar: dê entrada da nota no estoque e depois ligue a nota aqui.
          {ped.previsao_entrega ? ` Entrega combinada para ${formatarData(ped.previsao_entrega)}.` : ""}
        </Alerta>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem] [&>*]:min-w-0">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Produtos</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <THead>
                  <Tr>
                    <Th>Produto</Th>
                    <Th className="text-right">Quantidade</Th>
                    <Th className="text-right">Preço</Th>
                    <Th className="text-right">Total</Th>
                    {situacao !== "aguardando" && situacao !== "reprovado" ? <Th className="text-right">Recebido</Th> : null}
                  </Tr>
                </THead>
                <TBody>
                  {listaItens.map((i) => {
                    const completo = Number(i.quantidade_recebida) >= Number(i.quantidade);
                    return (
                      <Tr key={i.id}>
                        <Td>
                          {i.descricao}
                          {i.medidasResumo ? (
                            <span className="mt-0.5 block text-xs text-muted-foreground" data-testid="medidas-item">
                              {i.medidasResumo}
                              <span className="block">{i.medidasTexto}</span>
                            </span>
                          ) : null}
                        </Td>
                        <Td className="whitespace-nowrap text-right tabular-nums">
                          {formatarQuantidade(i.quantidade)} {i.unidade}
                        </Td>
                        <Td className="whitespace-nowrap text-right tabular-nums">{formatarMoeda(i.preco_unitario)}</Td>
                        <Td className="whitespace-nowrap text-right tabular-nums">{formatarMoeda(i.total)}</Td>
                        {situacao !== "aguardando" && situacao !== "reprovado" ? (
                          <Td className={`text-right tabular-nums ${completo ? "text-sucesso-fg" : ""}`}>{formatarQuantidade(i.quantidade_recebida)}</Td>
                        ) : null}
                      </Tr>
                    );
                  })}
                </TBody>
              </Table>
              <dl className="ml-auto mt-3 max-w-xs space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Produtos</dt>
                  <dd className="tabular-nums">{formatarMoeda(ped.total_itens)}</dd>
                </div>
                {Number(ped.desconto) > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Desconto</dt>
                    <dd className="tabular-nums">− {formatarMoeda(ped.desconto)}</dd>
                  </div>
                ) : null}
                {Number(ped.frete) > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Frete</dt>
                    <dd className="tabular-nums">{formatarMoeda(ped.frete)}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between text-base font-semibold">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatarMoeda(ped.total)}</dd>
                </div>
              </dl>
              {ped.observacao ? <p className="mt-3 whitespace-pre-line rounded-md bg-muted p-3 text-sm">{ped.observacao}</p> : null}
            </CardContent>
          </Card>

          {(recebimentos ?? []).length ? (
            <Card>
              <CardHeader>
                <CardTitle>Notas recebidas</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-border text-sm">
                  {(recebimentos ?? []).map((r) => (
                    <li key={r.id} className="flex justify-between gap-3 py-2">
                      <span>
                        Nota {r.nota_numero ?? "s/nº"} <span className="text-muted-foreground">· ligada em {formatarDataHora(r.created_at)}</span>
                      </span>
                      <span className="tabular-nums">{formatarMoeda(r.nota_valor)}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Pagamento</CardTitle>
              <CardDescription>
                {ped.parcelas > 1 ? `${ped.parcelas} parcelas a cada ${ped.intervalo_dias} dias` : "Parcela única"} · 1º vencimento {formatarData(ped.primeiro_vencimento)}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {contasAtivas.length ? (
                <ul className="divide-y divide-border text-sm" aria-label="Contas a pagar do pedido">
                  {contasAtivas.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-2 py-2" data-testid="conta-pedido">
                      <span>
                        {formatarData(c.data_vencimento)}
                        <span className="block text-xs text-muted-foreground">
                          {c.nota_numero ? `Nota ${c.nota_numero}` : "Planejada pelo pedido"} · {SITUACAO_CONTA[c.situacao] ?? c.situacao}
                        </span>
                      </span>
                      <span className="tabular-nums">{formatarMoeda(c.valor_previsto)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {situacao === "aguardando" || situacao === "reprovado" ? "As contas a pagar nascem quando o pedido é aprovado." : "Nenhuma conta em aberto."}
                </p>
              )}
              {contasCanceladas.length ? (
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">Substituídas ou canceladas ({contasCanceladas.length})</summary>
                  <ul className="mt-1 space-y-1">
                    {contasCanceladas.map((c) => (
                      <li key={c.id}>
                        {formatarData(c.data_vencimento)} — {formatarMoeda(c.valor_previsto)}: {c.motivo_cancelamento}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              {ctx.pode("financeiro.ver") && contasAtivas.length ? (
                <Link href={`/e/${empresaId}/financeiro/pagar`} className="block text-sm underline">
                  Ver no contas a pagar
                </Link>
              ) : null}
            </CardContent>
          </Card>
          {situacao === "aguardando" || situacao === "reprovado" || (situacao === "aprovado" && aprova) ? (
            <div className="flex justify-end">
              <CancelarPedidoCompra empresaId={empresaId} pedidoId={pedidoId} />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
