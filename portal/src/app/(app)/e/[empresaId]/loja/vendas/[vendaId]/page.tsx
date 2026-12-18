import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileCheck2, MessageCircle, Pencil, Printer, ShoppingCart } from "lucide-react";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alerta } from "@/components/ui/feedback";
import { Table, TBody, TFoot, Td, Th, THead, Tr } from "@/components/ui/table";
import { LojaIndisponivel, NavegacaoLoja } from "@/components/loja/navegacao-loja";
import { CancelarVenda } from "@/components/loja/acoes-venda";
import { CancelarVendaFechada, type PagamentoParaDevolver } from "@/components/loja/cancelar-venda-fechada";
import { cancelarVendaCaixaFechado } from "@/lib/gestao/cancelar-autorizado";
import { TrocarVendedor } from "@/components/loja/vendedores";
import { NotaDaVenda } from "@/components/loja/nota-da-venda";
import { notaNaVenda, situacaoNotaDaVendaCom } from "@/lib/gestao/nfe-venda";
import { hojeLocal, obterContextoLoja } from "@/lib/gestao/contexto";
import { FORMAS_PAGAMENTO, formatarQuantidade, hora, parcelasDoPrazo, type FormaPagamento, un } from "@/lib/gestao/rotulos";
import { temPrazo } from "@/lib/gestao/duplicatas";
import { CartaoOsDaVenda, type OsDaVendaResumo } from "@/components/loja/os-da-venda";
import { carregarOsVenda, podeOsNaVenda } from "@/lib/os/venda-dados";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarData, formatarDataHora, formatarDocumento, formatarTelefone } from "@/lib/formatos";
import { envPublico } from "@/lib/env";
import { linkPublicoOrcamento, linkWhatsAppOrcamento, mensagemOrcamento, telefoneComDdd } from "@/lib/gestao/orcamento-link";

export const metadata: Metadata = { title: "Venda" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nome = (p: unknown) => (p as { nome?: string } | null)?.nome ?? null;

const SITUACAO_LANC: Record<string, { rotulo: string; variante: "sucesso" | "alerta" | "info" | "perigo" }> = {
  quitado: { rotulo: "Recebido", variante: "sucesso" },
  parcial: { rotulo: "Parcial", variante: "alerta" },
  aberto: { rotulo: "A receber", variante: "info" },
  cancelado: { rotulo: "Cancelado", variante: "perigo" },
};

export default async function PaginaVenda({ params }: PageProps<"/e/[empresaId]/loja/vendas/[vendaId]">) {
  const { empresaId, vendaId } = await params;
  if (!UUID.test(vendaId)) notFound();
  const ctx = await obterContextoLoja(empresaId);
  if (!ctx.vende) return <LojaIndisponivel empresaId={empresaId} equipe={ctx.equipe} ativa={ctx.lojaAtiva} notas={ctx.notas} />;

  const { data: v } = await ctx.supabase
    .from("vendas")
    .select(
      "*, vendedor:perfis!vendas_vendedor_id_fkey(nome), cancelador:perfis!vendas_cancelada_por_fkey(nome), sessao:caixa_sessoes(id, caixa_nome, status), venda_itens(id, ordem, produto_id, codigo, descricao, unidade, pecas, comprimento_m, quantidade, preco_tabela, preco_unitario, desconto, total, variacao), venda_pagamentos(*)",
    )
    .eq("id", vendaId)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (!v) notFound();
  const orcamento = v.tipo === "orcamento";
  const [{ data: parcelas }, { data: origem }, { data: virou }, { data: listaVendedores }, { data: trocas }, { data: comissao }, { data: autorizadores }, nota, docs, { data: alteracoes }] = await Promise.all([
    ctx.pode("financeiro.ver") && !orcamento
      ? ctx.supabase
          .from("lancamentos")
          .select("id, descricao, data_vencimento, valor_previsto, valor_baixado, situacao, parcela_numero")
          .eq("empresa_id", empresaId)
          .eq("origem", "venda")
          .eq("origem_referencia", vendaId)
          .order("data_vencimento")
      : Promise.resolve({ data: null }),
    v.orcamento_id ? ctx.supabase.from("vendas").select("id, numero").eq("id", v.orcamento_id).maybeSingle() : Promise.resolve({ data: null }),
    orcamento && v.status === "convertido" ? ctx.supabase.from("vendas").select("id, numero").eq("orcamento_id", v.id).eq("tipo", "venda").maybeSingle() : Promise.resolve({ data: null }),
    ctx.supabase.rpc("loja_vendedores_lista", { p_empresa_id: empresaId }),
    ctx.supabase.from("venda_vendedor_trocas").select("id, de_vendedor_id, para_vendedor_id, motivo, created_at, quem:perfis!venda_vendedor_trocas_trocado_por_fkey(nome)").eq("venda_id", vendaId).order("created_at"),
    // O banco só entrega a comissão a quem gerencia a loja ou ao próprio vendedor
    !orcamento ? ctx.supabase.from("venda_comissoes").select("percentual, valor, lancamento_id").eq("venda_id", vendaId).maybeSingle() : Promise.resolve({ data: null }),
    v.status === "aberto" || v.status === "concluida" ? ctx.supabase.rpc("loja_autorizadores_cancelamento", { p_empresa_id: empresaId }) : Promise.resolve({ data: [] }),
    // A nota da venda (cupom ou NF-e) vem de uma função do banco: quem vende acompanha só a da própria venda
    !orcamento ? situacaoNotaDaVendaCom(ctx.supabase, vendaId) : Promise.resolve(null),
    !orcamento && v.status === "concluida" && v.documento_fiscal ? notaNaVenda(ctx.supabase, empresaId) : Promise.resolve(null),
    !orcamento && v.alterada_em
      ? ctx.supabase
          .from("venda_alteracoes")
          .select("id, motivo, antes, depois, created_at, quem:perfis!venda_alteracoes_alterada_por_fkey(nome)")
          .eq("venda_id", vendaId)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: null }),
  ]);
  const nomesVendedores = new Map((listaVendedores ?? []).map((x) => [x.id, x.nome]));
  const vendedorLoja = v.loja_vendedor_id ? (nomesVendedores.get(v.loja_vendedor_id) ?? "Vendedor") : null;

  const sessao = v.sessao as { id: string; caixa_nome: string; status: string } | null;
  // Nota que ainda trava o cancelamento da venda (a caminho, autorizada ou sem resposta)
  const notaPrende = Boolean(nota?.situacao && ["na_fila", "enviando", "aguardando", "autorizada", "cancelando", "falha"].includes(nota.situacao));
  const itens = [...(v.venda_itens ?? [])].sort((a, b) => a.ordem - b.ordem);
  const pagamentos = v.venda_pagamentos ?? [];
  // OS da venda (forma de entrega e horários) e o que precisa para gerar uma
  const osNaVenda = !orcamento && podeOsNaVenda(ctx);
  const [osDaVendaR, osConfig] = osNaVenda
    ? await Promise.all([ctx.supabase.rpc("os_da_venda", { p_venda_id: v.id }), carregarOsVenda(ctx, empresaId)])
    : [{ data: null }, null];
  const osDaVenda = (osDaVendaR.data ?? null) as unknown as OsDaVendaResumo | null;
  const aPrazo = !orcamento && temPrazo(pagamentos);
  const doSite = v.origem === "site";
  const titulo = `${orcamento ? (doSite ? "Pedido do site" : "Orçamento") : "Venda"} nº ${v.numero}`;
  const situacao =
    v.status === "concluida"
      ? { rotulo: "Concluída", variante: "sucesso" as const }
      : v.status === "cancelada"
        ? { rotulo: "Cancelada", variante: "perigo" as const }
        : v.status === "aberto"
          ? { rotulo: "Em aberto", variante: "info" as const }
          : { rotulo: "Virou venda", variante: "neutro" as const };
  // Quem vende pede o cancelamento; quem pode cancelar autoriza com a senha
  const podeCancelar = orcamento ? v.status === "aberto" : v.status === "concluida" && sessao?.status === "aberto" && !notaPrende;
  // Caixa da venda já fechado: cancela com a senha do empresário e devolve hoje (o fechamento daquele dia não muda)
  const podeCancelarFechada = !orcamento && v.status === "concluida" && sessao !== null && sessao.status !== "aberto" && !notaPrende;
  const [previaR, autorizadoresFechadaR] = podeCancelarFechada
    ? await Promise.all([
        ctx.supabase.rpc("gestao_venda_cancelamento_previa", { p_venda_id: v.id }),
        ctx.supabase.rpc("loja_autorizadores_cancelamento_fechada", { p_empresa_id: empresaId }),
      ])
    : [{ data: null }, { data: null }];
  const previa = previaR.data as unknown as {
    pagamentos: { id: string; forma: string; nome: string; recebido: number | string; em_aberto: number | string; conta_id: string | null }[];
    itens: { descricao: string; quantidade: number | string; unidade: string; estoque: boolean }[];
    contas: { id: string; nome: string }[];
    caixa_aberto: { nome: string } | null;
  } | null;
  const pagamentosDevolver: PagamentoParaDevolver[] = (previa?.pagamentos ?? []).map((p) => ({
    id: p.id,
    nome: p.nome,
    dinheiro: p.forma === "dinheiro",
    cartao: p.forma === "cartao_credito" || p.forma === "cartao_debito",
    recebido: Number(p.recebido),
    emAberto: Number(p.em_aberto),
    contaId: p.conta_id,
  }));
  // Alterar a venda do dia (preço, quantidade, desconto e pagamento): mesmo dia, caixa aberto, sem nota
  const podeAlterar = !orcamento && v.status === "concluida" && ctx.pode("gestao.alterar") && v.data === hojeLocal() && sessao?.status === "aberto" && !notaPrende;
  const notaAtiva = Boolean(nota?.situacao && !["cancelada", "descartada", "rejeitada", "denegada", "falha"].includes(nota.situacao));
  // NF-e completa pela tela de notas (cliente, transporte...) para a venda que não pediu nota no caixa
  const podeNfe = !orcamento && v.status === "concluida" && ctx.pode("nfe.emitir") && !notaAtiva && !v.documento_fiscal;
  // Orçamento pelo WhatsApp do aparelho: a mensagem vai pronta com o link do orçamento (sem login)
  const linkOrcamento = orcamento && v.status === "aberto" && v.codigo_publico ? linkPublicoOrcamento(envPublico.siteUrl(), v.codigo_publico) : null;
  const whatsOrcamento = linkOrcamento
    ? linkWhatsAppOrcamento(
        v.cliente_telefone,
        mensagemOrcamento({ cliente: v.cliente_nome, numero: v.numero, loja: ctx.acesso.nome_fantasia ?? ctx.acesso.razao_social, total: v.total, validade: v.validade, link: linkOrcamento }),
      )
    : null;

  return (
    <>
      <CabecalhoPagina
        titulo={
          <span className="flex flex-wrap items-center gap-2">
            {titulo} <Badge variante={situacao.variante}>{situacao.rotulo}</Badge>
            {doSite && !orcamento ? <Badge variante="info">Pedido do site</Badge> : null}
            {!orcamento && v.alterada_em ? <Badge variante="alerta">Alterada</Badge> : null}
          </span>
        }
        descricao={`${formatarData(v.data)} às ${hora(v.created_at)}${vendedorLoja ? ` · vendedor: ${vendedorLoja}` : nome(v.vendedor) ? ` · ${orcamento ? "feito" : "vendido"} por ${nome(v.vendedor)}` : ""}${sessao ? ` · ${sessao.caixa_nome}` : ""}`}
        voltar={{ href: `/e/${empresaId}/loja/vendas${orcamento ? "?tipo=orcamento" : ""}`, rotulo: "Vendas e orçamentos" }}
        acoes={
          <>
            {orcamento && v.status === "aberto" ? (
              <Button asChild>
                <Link href={`/e/${empresaId}/loja/vender?orcamento=${v.id}`}>
                  <ShoppingCart /> Vender este orçamento
                </Link>
              </Button>
            ) : null}
            {whatsOrcamento ? (
              <Button asChild variante="secundario">
                <a href={whatsOrcamento} target="_blank" rel="noopener noreferrer" data-testid="whatsapp-orcamento">
                  <MessageCircle /> {telefoneComDdd(v.cliente_telefone) ? "Enviar pelo WhatsApp" : "Enviar pelo WhatsApp (escolher contato)"}
                </a>
              </Button>
            ) : null}
            {orcamento && v.status === "aberto" && !doSite ? (
              <Button asChild variante="contorno">
                <Link href={`/e/${empresaId}/loja/orcamento?editar=${v.id}`}>
                  <Pencil /> Editar
                </Link>
              </Button>
            ) : null}
            {podeNfe ? (
              <Button asChild variante="secundario">
                <Link href={`/e/${empresaId}/notas-produto/nova?venda=${v.id}`}>
                  <FileCheck2 /> Emitir NF-e desta venda
                </Link>
              </Button>
            ) : null}
            {podeAlterar ? (
              <Button asChild variante="contorno">
                <Link href={`/e/${empresaId}/loja/vendas/${v.id}/alterar`}>
                  <Pencil /> Alterar venda
                </Link>
              </Button>
            ) : null}
            <Button asChild variante="contorno">
              <a href={`/impressao/venda/${v.id}`} target="_blank" rel="noopener">
                <Printer /> {orcamento ? "Imprimir orçamento" : aPrazo ? "Termo de entrega" : "Imprimir comprovante"}
              </a>
            </Button>
            {aPrazo ? (
              <Button asChild variante="contorno">
                <a href={`/impressao/venda/${v.id}/duplicatas`} target="_blank" rel="noopener">
                  <Printer /> Duplicatas
                </a>
              </Button>
            ) : null}
            {podeCancelar ? <CancelarVenda empresaId={empresaId} vendaId={v.id} orcamento={orcamento} autorizadores={(autorizadores ?? []).map((a) => ({ id: a.id, nome: a.nome }))} /> : null}
            {podeCancelarFechada && previa && sessao ? (
              <CancelarVendaFechada
                numero={v.numero}
                caixa={{ nome: sessao.caixa_nome, data: v.data }}
                hoje={hojeLocal()}
                itens={previa.itens.map((i) => ({ descricao: i.descricao, quantidade: Number(i.quantidade), unidade: i.unidade, estoque: i.estoque }))}
                pagamentos={pagamentosDevolver}
                contas={previa.contas}
                caixaAberto={previa.caixa_aberto}
                autorizadores={(autorizadoresFechadaR.data ?? []).map((a) => ({ id: a.id, nome: a.nome }))}
                acao={cancelarVendaCaixaFechado.bind(null, empresaId, v.id)}
              />
            ) : null}
          </>
        }
      />
      <NavegacaoLoja empresaId={empresaId} configurar={ctx.gerente || ctx.equipe} />
      <div className="space-y-4">
        {v.status === "cancelada" ? (
          <Alerta tom="perigo" titulo={`${orcamento ? "Orçamento cancelado" : "Venda cancelada"} em ${formatarDataHora(v.cancelada_em)}${nome(v.cancelador) ? ` por ${nome(v.cancelador)}` : ""}`}>
            Motivo: {v.motivo_cancelamento ?? "—"}
            {orcamento
              ? ""
              : v.cancelada_apos_fechamento
                ? ` Cancelada depois do fechamento do caixa: o fechamento daquele dia não mudou, os produtos voltaram ao estoque, as parcelas a prazo em aberto foram canceladas${Number(v.devolucao_total ?? 0) > 0 ? ` e a devolução de ${formatarMoeda(v.devolucao_total)} entrou no Financeiro em ${formatarData(v.cancelada_em)}` : ""}.`
                : " Os produtos voltaram ao estoque e os recebimentos foram cancelados no Financeiro."}
          </Alerta>
        ) : null}
        {origem ? (
          <p className="text-sm text-muted-foreground">
            Veio do{" "}
            <Link href={`/e/${empresaId}/loja/vendas/${origem.id}`} className="text-primary hover:underline">
              orçamento nº {origem.numero}
            </Link>
            .
          </p>
        ) : null}
        {virou ? (
          <Alerta tom="sucesso">
            Este orçamento virou a{" "}
            <Link href={`/e/${empresaId}/loja/vendas/${virou.id}`} className="underline">
              venda nº {virou.numero}
            </Link>
            .
          </Alerta>
        ) : null}
        {!orcamento && (nota?.situacao || (v.status === "concluida" && v.documento_fiscal)) ? (
          <NotaDaVenda
            empresaId={empresaId}
            vendaId={v.id}
            pedida={v.status === "concluida" && (v.documento_fiscal === "nfe" || v.documento_fiscal === "nfce") ? v.documento_fiscal : null}
            nota={nota}
            disponiveis={{ nfe: Boolean(docs?.nfe.disponivel), nfce: Boolean(docs?.nfce.disponivel) }}
            podeVerNotas={ctx.pode("nfe.emitir")}
          />
        ) : null}
        {notaPrende && podeCancelarSeNaoFosseANota(v.status, sessao?.status) ? (
          <Alerta tom="info">
            Para cancelar esta venda, cancele antes a nota fiscal dela{ctx.pode("nfe.emitir") ? " (em Ver a nota)" : " (peça a quem emite as notas da empresa)"}.
          </Alerta>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Itens</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <THead>
                  <tr>
                    <Th>Produto</Th>
                    <Th className="text-right">Quantidade</Th>
                    <Th className="text-right">Preço</Th>
                    <Th className="text-right">Desconto</Th>
                    <Th className="text-right">Total</Th>
                  </tr>
                </THead>
                <TBody>
                  {itens.map((i) => (
                    <Tr key={i.id}>
                      <Td>
                        {i.descricao}
                        {i.variacao ? <span className="block text-sm font-medium">Opção escolhida: {i.variacao}</span> : null}
                        <span className="block text-xs text-muted-foreground">
                          {i.codigo}
                          {i.pecas ? ` · ${formatarQuantidade(i.pecas, 3)} peça(s)${i.comprimento_m ? ` de ${formatarQuantidade(i.comprimento_m, 3)} m` : ""}` : ""}
                        </span>
                      </Td>
                      <Td className="text-right numero">
                        {formatarQuantidade(i.quantidade)} {un(i.unidade)}
                      </Td>
                      <Td className="text-right numero">
                        {formatarMoeda(i.preco_unitario)}
                        {i.preco_tabela != null && dec(i.preco_tabela).gt(dec(i.preco_unitario)) ? (
                          <span className="block text-xs text-muted-foreground line-through">{formatarMoeda(i.preco_tabela)}</span>
                        ) : null}
                      </Td>
                      <Td className="text-right numero">{dec(i.desconto).gt(0) ? formatarMoeda(i.desconto) : "—"}</Td>
                      <Td className="text-right numero font-medium">{formatarMoeda(i.total)}</Td>
                    </Tr>
                  ))}
                </TBody>
                <TFoot>
                  <tr>
                    <Td colSpan={4} className="text-right">
                      Subtotal
                    </Td>
                    <Td className="text-right numero">{formatarMoeda(v.subtotal)}</Td>
                  </tr>
                  {dec(v.desconto).gt(0) ? (
                    <tr>
                      <Td colSpan={4} className="text-right">
                        Desconto
                      </Td>
                      <Td className="text-right numero">− {formatarMoeda(v.desconto)}</Td>
                    </tr>
                  ) : null}
                  {dec(v.frete).gt(0) ? (
                    <tr>
                      <Td colSpan={4} className="text-right">
                        Frete / entrega
                      </Td>
                      <Td className="text-right numero">{formatarMoeda(v.frete)}</Td>
                    </tr>
                  ) : null}
                  <tr>
                    <Td colSpan={4} className="text-right font-semibold">
                      Total
                    </Td>
                    <Td className="text-right numero text-base font-bold">{formatarMoeda(v.total)}</Td>
                  </tr>
                </TFoot>
              </Table>
              {v.observacao || v.entrega ? (
                <div className="mt-4 space-y-1 text-sm">
                  {v.entrega ? (
                    <p>
                      <strong>Entrega:</strong> {v.entrega}
                    </p>
                  ) : null}
                  {v.observacao ? (
                    <p>
                      <strong>Observação:</strong> {v.observacao}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
          {!orcamento && osNaVenda ? (
            <CartaoOsDaVenda
              empresaId={empresaId}
              vendaId={v.id}
              os={osDaVenda}
              config={v.status === "concluida" ? osConfig : null}
              podeGerar={v.status === "concluida"}
              podeAbrirOs={ctx.pode("os.operar")}
              iniciadaEm={v.iniciada_em}
              finalizadaEm={v.created_at}
              enderecoVenda={v.entrega}
            />
          ) : null}
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Cliente</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p className="font-medium">{v.cliente_nome ?? "Consumidor (sem identificação)"}</p>
                {v.cliente_documento ? <p className="text-muted-foreground">{formatarDocumento(v.cliente_documento)}</p> : null}
                {v.cliente_telefone ? <p className="text-muted-foreground">{formatarTelefone(v.cliente_telefone)}</p> : null}
                {doSite && v.cliente_telefone ? (
                  <a href={`https://wa.me/55${v.cliente_telefone}?text=${encodeURIComponent(`Olá, ${v.cliente_nome ?? ""}! Aqui é da loja, sobre o seu pedido nº ${v.numero} pelo site.`)}`} target="_blank" rel="noopener noreferrer" className="inline-block pt-1 text-primary hover:underline">
                    Chamar no WhatsApp
                  </a>
                ) : null}
                {orcamento && v.validade ? <p className="pt-2">Válido até {formatarData(v.validade)}</p> : null}
              </CardContent>
            </Card>

            <Card data-testid="card-vendedor">
              <CardHeader className="flex-row items-center justify-between gap-2">
                <CardTitle>Vendedor</CardTitle>
                {ctx.gerente && v.status !== "cancelada" && (listaVendedores ?? []).some((x) => x.ativo) ? (
                  <TrocarVendedor
                    empresaId={empresaId}
                    vendaId={v.id}
                    atual={v.loja_vendedor_id}
                    vendedores={(listaVendedores ?? []).filter((x) => x.ativo).map((x) => ({ id: x.id, nome: x.nome }))}
                  />
                ) : null}
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="font-medium">{vendedorLoja ?? "Sem vendedor"}</p>
                {comissao ? (
                  <p className="text-muted-foreground">
                    Comissão: {Number(comissao.percentual).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% = {formatarMoeda(comissao.valor ?? 0)}
                    {comissao.lancamento_id ? " · lançada no Contas a pagar" : ""}
                  </p>
                ) : null}
                {nome(v.vendedor) ? <p className="text-xs text-muted-foreground">Registrado por {nome(v.vendedor)}</p> : null}
                {trocas?.length ? (
                  <ul className="space-y-1 border-t border-border pt-2 text-xs text-muted-foreground" aria-label="Trocas de vendedor">
                    {trocas.map((t) => (
                      <li key={t.id}>
                        {formatarDataHora(t.created_at)}: {t.de_vendedor_id ? (nomesVendedores.get(t.de_vendedor_id) ?? "—") : "sem vendedor"} →{" "}
                        <strong>{nomesVendedores.get(t.para_vendedor_id) ?? "—"}</strong>
                        {nome(t.quem) ? ` por ${nome(t.quem)}` : ""} — {t.motivo}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </CardContent>
            </Card>

            {alteracoes?.length ? (
              <Card data-testid="alteracoes-venda">
                <CardHeader>
                  <CardTitle>Alterações</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {alteracoes.map((a) => {
                    const antes = a.antes as unknown as RetratoVenda;
                    const depois = a.depois as unknown as RetratoVenda;
                    return (
                      <div key={a.id} className="space-y-1 border-b border-border pb-3 last:border-0 last:pb-0">
                        <p className="font-medium">
                          {formatarMoeda(antes.total)} → {formatarMoeda(depois.total)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatarDataHora(a.created_at)}
                          {nome(a.quem) ? ` por ${nome(a.quem)}` : ""} — {a.motivo}
                        </p>
                        <details className="text-xs">
                          <summary className="cursor-pointer text-muted-foreground">Como era antes</summary>
                          <ul className="mt-1 space-y-0.5">
                            {antes.itens.map((i, n) => (
                              <li key={n}>
                                {formatarQuantidade(i.quantidade)} {un(i.unidade)} × {formatarMoeda(i.preco_unitario)} — {i.descricao}
                              </li>
                            ))}
                            {Number(antes.desconto) > 0 ? <li>Desconto: {formatarMoeda(antes.desconto)}</li> : null}
                            {Number(antes.frete) > 0 ? <li>Frete: {formatarMoeda(antes.frete)}</li> : null}
                            <li>Pagamento: {antes.pagamentos.map((p) => `${p.nome ?? FORMAS_PAGAMENTO[p.forma as FormaPagamento] ?? p.forma} ${formatarMoeda(p.valor)}`).join(" · ")}</li>
                          </ul>
                        </details>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            ) : null}

            {!orcamento ? (
              <Card>
                <CardHeader>
                  <CardTitle>Pagamento</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {pagamentos.map((p) => (
                    <div key={p.id}>
                      <div className="flex justify-between gap-2">
                        <span className="font-medium">
                          {p.forma_nome ?? FORMAS_PAGAMENTO[p.forma as FormaPagamento]}
                          {p.parcelas > 1 ? ` em ${p.parcelas}x` : ""}
                        </span>
                        <span className="numero">{formatarMoeda(p.valor)}</span>
                      </div>
                      {dec(p.taxa ?? 0).gt(0) ? (
                        <p className="text-xs text-muted-foreground">
                          Taxa da maquininha {formatarMoeda(p.taxa)} (despesa “Taxas de cartão”) · líquido {formatarMoeda(dec(p.valor).minus(dec(p.taxa)))}
                        </p>
                      ) : null}
                      {p.forma === "dinheiro" && p.valor_recebido != null && dec(p.valor_recebido).gt(dec(p.valor)) ? (
                        <p className="text-xs text-muted-foreground">
                          Recebeu {formatarMoeda(p.valor_recebido)} · troco {formatarMoeda(dec(p.valor_recebido).minus(dec(p.valor)))}
                        </p>
                      ) : null}
                      {p.forma === "a_prazo" && p.primeiro_vencimento && !parcelas ? (
                        <ul className="mt-1 text-xs text-muted-foreground">
                          {parcelasDoPrazo(p.valor, p.parcelas, p.primeiro_vencimento, p.intervalo_dias ?? 30).map((x) => (
                            <li key={x.numero}>
                              {x.numero}ª · {formatarData(x.vencimento)} · {formatarMoeda(x.valor)}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ))}
                  {parcelas?.length ? (
                    <div className="border-t border-border pt-2">
                      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">No Financeiro</p>
                      <ul className="space-y-1">
                        {parcelas.map((l) => {
                          const s = SITUACAO_LANC[l.situacao] ?? SITUACAO_LANC.aberto;
                          return (
                            <li key={l.id} className="flex items-center justify-between gap-2 text-xs">
                              <span>
                                {l.parcela_numero ? `${l.parcela_numero}ª · ` : ""}vence {formatarData(l.data_vencimento)}
                              </span>
                              <span className="flex items-center gap-1.5">
                                <span className="numero">{formatarMoeda(l.valor_previsto)}</span>
                                <Badge variante={s.variante}>{s.rotulo}</Badge>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                      <Link href={`/e/${empresaId}/financeiro/lancamentos?tipo=receber&situacao=em_aberto`} className="mt-2 inline-block text-xs text-primary hover:underline">
                        Abrir contas a receber
                      </Link>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}

/** A venda poderia ser cancelada aqui se não fosse a nota (caixa ainda aberto). */
/** Como a venda estava (ou ficou) numa alteração: o banco guarda este retrato. */
interface RetratoVenda {
  total: number;
  desconto: number;
  frete: number;
  itens: { descricao: string; unidade: string; quantidade: number; preco_unitario: number }[];
  pagamentos: { forma: string; nome: string | null; valor: number }[];
}

function podeCancelarSeNaoFosseANota(status: string, caixa: string | undefined) {
  return status === "concluida" && caixa === "aberto";
}
