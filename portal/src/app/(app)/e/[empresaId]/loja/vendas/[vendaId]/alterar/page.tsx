import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { LojaIndisponivel, NavegacaoLoja } from "@/components/loja/navegacao-loja";
import { PontoDeVenda, type OrcamentoInicial, type PagamentoInicial } from "@/components/loja/ponto-de-venda";
import { hojeLocal, obterContextoLoja } from "@/lib/gestao/contexto";
import { notaNaVenda, situacaoNotaDaVendaCom } from "@/lib/gestao/nfe-venda";
import { carregarPdv } from "@/lib/gestao/pdv-dados";
import { FORMAS_PAGAMENTO, type FormaPagamento } from "@/lib/gestao/rotulos";

export const metadata: Metadata = { title: "Alterar venda" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOTA_PRENDE = ["na_fila", "enviando", "aguardando", "autorizada", "cancelando", "falha"];

/**
 * Alterar a venda do dia (permissão "Alterar vendas do dia"): a mesma tela do
 * caixa, já com os itens e os pagamentos da venda. O banco confere de novo o
 * dia, o caixa aberto, a nota e as parcelas antes de gravar.
 */
export default async function PaginaAlterarVenda({ params }: PageProps<"/e/[empresaId]/loja/vendas/[vendaId]/alterar">) {
  const { empresaId, vendaId } = await params;
  if (!UUID.test(vendaId)) notFound();
  const ctx = await obterContextoLoja(empresaId);
  if (!ctx.lojaAtiva || ctx.notas) return <LojaIndisponivel empresaId={empresaId} equipe={ctx.equipe} ativa={ctx.lojaAtiva} notas={ctx.notas} />;
  if (!ctx.pode("gestao.alterar")) notFound();

  const { data: v } = await ctx.supabase
    .from("vendas")
    .select(
      "id, numero, tipo, status, data, cliente_id, cliente_nome, cliente_documento, cliente_telefone, desconto, frete, observacao, entrega, loja_vendedor_id, sessao:caixa_sessoes(status), venda_itens(ordem, produto_id, descricao, pecas, comprimento_m, quantidade, preco_unitario, desconto), venda_pagamentos(forma, forma_pagamento_id, forma_nome, valor, valor_recebido, parcelas, primeiro_vencimento)",
    )
    .eq("id", vendaId)
    .eq("empresa_id", empresaId)
    .eq("tipo", "venda")
    .maybeSingle();
  if (!v) notFound();

  const [dados, nfe, nota] = await Promise.all([
    carregarPdv(ctx.supabase, empresaId, null),
    notaNaVenda(ctx.supabase, empresaId),
    situacaoNotaDaVendaCom(ctx.supabase, vendaId),
  ]);
  const itens = [...(v.venda_itens ?? [])].sort((a, b) => a.ordem - b.ordem);
  const ativos = new Set(dados.produtos.map((p) => p.id));
  const desativado = itens.find((i) => !ativos.has(i.produto_id));
  const sessao = v.sessao as { status: string } | null;

  const bloqueio =
    v.status !== "concluida"
      ? "Esta venda está cancelada e não pode ser alterada."
      : v.data !== hojeLocal()
        ? "A venda só pode ser alterada no mesmo dia em que foi feita. Para corrigir uma venda de outro dia, fale com o escritório."
        : sessao?.status !== "aberto"
          ? "O caixa desta venda já foi fechado, então ela não pode mais ser alterada. Para corrigir, fale com o escritório."
          : nota?.situacao && NOTA_PRENDE.includes(nota.situacao)
            ? "Esta venda tem nota fiscal. Cancele a nota antes de alterar a venda."
            : desativado
              ? `O produto "${desativado.descricao}" foi desativado no cadastro. Ative-o de novo para alterar esta venda.`
              : null;

  const voltar = (
    <Button asChild variante="contorno">
      <Link href={`/e/${empresaId}/loja/vendas/${vendaId}`}>
        <ArrowLeft /> Voltar à venda
      </Link>
    </Button>
  );

  if (bloqueio) {
    return (
      <>
        <CabecalhoPagina titulo={`Alterar a venda nº ${v.numero}`} acoes={voltar} />
        <NavegacaoLoja empresaId={empresaId} configurar={ctx.gerente || ctx.equipe} />
        <Alerta tom="alerta">{bloqueio}</Alerta>
      </>
    );
  }

  const inicial: OrcamentoInicial = {
    id: v.id,
    numero: Number(v.numero),
    cliente: dados.clientes.find((c) => c.id === v.cliente_id) ?? (v.cliente_id ? { id: v.cliente_id, nome: v.cliente_nome ?? "Cliente", documento: v.cliente_documento, telefone: v.cliente_telefone } : null),
    clienteNome: v.cliente_id ? null : v.cliente_nome,
    clienteDocumento: v.cliente_id ? null : v.cliente_documento,
    clienteTelefone: v.cliente_id ? null : v.cliente_telefone,
    itens: itens.map((i) => ({
      produto_id: i.produto_id,
      pecas: i.pecas === null ? null : String(i.pecas),
      comprimento_m: i.comprimento_m === null ? null : String(i.comprimento_m),
      quantidade: String(i.quantidade),
      preco_unitario: String(i.preco_unitario),
      desconto: String(i.desconto),
    })),
    desconto: String(v.desconto),
    frete: String(v.frete),
    observacao: v.observacao,
    entrega: v.entrega,
    vendedorId: v.loja_vendedor_id,
  };
  const pagamentos: PagamentoInicial[] = (v.venda_pagamentos ?? []).map((p) => ({
    forma: p.forma as FormaPagamento,
    formaId: p.forma_pagamento_id,
    nome: p.forma_nome ?? FORMAS_PAGAMENTO[p.forma as FormaPagamento] ?? p.forma,
    valor: String(p.valor),
    valorRecebido: p.valor_recebido === null ? null : String(p.valor_recebido),
    parcelas: Number(p.parcelas ?? 1),
    vencimento: p.primeiro_vencimento,
  }));

  return (
    <>
      <CabecalhoPagina
        titulo={`Alterar a venda nº ${v.numero}`}
        descricao="Só no mesmo dia da venda, com o caixa dela aberto. Fica registrado quem alterou, o motivo e como era antes."
        acoes={voltar}
      />
      <NavegacaoLoja empresaId={empresaId} configurar={ctx.gerente || ctx.equipe} />
      <PontoDeVenda
        key={v.id}
        modo="alteracao"
        empresaId={empresaId}
        sessaoId={null}
        caixaNome=""
        produtos={dados.produtos}
        clientes={dados.clientes}
        permitirPrazo={dados.permitirPrazo}
        descontoSoNoTotal={dados.descontoSoNoTotal}
        orcamento={inicial}
        nota={nfe}
        etiqueta={dados.etiqueta}
        vendedores={[]}
        formas={dados.formas}
        alteracao={{ vendaId: v.id, numero: Number(v.numero), pagamentos }}
      />
    </>
  );
}
