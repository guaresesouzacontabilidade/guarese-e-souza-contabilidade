import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { obterSessao } from "@/lib/auth/sessao";
import { BotaoImprimir } from "@/components/loja/acoes-venda";
import { formatarQuantidade } from "@/lib/gestao/rotulos";
import { SITUACOES_COMPRA, parcelasPedido, resumoMedidas, textoMedidas, totaisMedidas, type MedidaPedido, type SituacaoPedidoCompra } from "@/lib/gestao/compras";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarCep, formatarData, formatarDocumento, formatarTelefone } from "@/lib/formatos";

export const metadata: Metadata = { title: "Pedido de compra" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pedido de compra para imprimir ou mandar em PDF ao fornecedor (folha A4). O banco só entrega a quem lança pedidos. */
export default async function ImpressaoPedidoCompra({ params }: PageProps<"/impressao/compra/[pedidoId]">) {
  const { pedidoId } = await params;
  if (!UUID.test(pedidoId)) notFound();
  const s = await obterSessao();
  if (!s) notFound();
  const { data: p } = await s.supabase
    .from("compras_pedidos")
    .select("*, fornecedor:contrapartes!compras_pedidos_fornecedor_fk(nome, documento, telefone, email, contato), compras_pedido_itens(ordem, descricao, unidade, quantidade, preco_unitario, total, medidas, espessura_cm, largura_cm)")
    .eq("id", pedidoId)
    .maybeSingle();
  if (!p) notFound();
  const { data: e } = await s.supabase
    .from("empresas")
    .select("razao_social, nome_fantasia, documento, logradouro, numero, bairro, cidade, uf, cep, telefone, logo_path, logo_atualizado_em, demonstracao")
    .eq("id", p.empresa_id)
    .maybeSingle();
  if (!e) notFound();
  const f = p.fornecedor as { nome: string; documento: string | null; telefone: string | null; email: string | null; contato: string | null } | null;
  const itens = [...(p.compras_pedido_itens ?? [])].sort((a, b) => a.ordem - b.ordem);
  const endereco = [[e.logradouro, e.numero].filter(Boolean).join(", "), e.bairro, [e.cidade, e.uf].filter(Boolean).join("/"), e.cep ? `CEP ${formatarCep(e.cep)}` : null]
    .filter(Boolean)
    .join(" · ");
  const parcelas = parcelasPedido(dec(p.total), p.parcelas, p.primeiro_vencimento, p.intervalo_dias);
  const situacao = SITUACOES_COMPRA[p.situacao as SituacaoPedidoCompra];

  return (
    <>
      <style>{`@page { size: A4; margin: 14mm; } @media print { body { background: #fff !important; } }`}</style>
      <div className="nao-imprimir sticky top-0 z-10 flex justify-center border-b border-black/10 bg-white/95 p-3 text-sm">
        <BotaoImprimir rotulo="Imprimir ou salvar em PDF" />
      </div>
      <main className="mx-auto max-w-[190mm] bg-white p-4 text-[13px] leading-snug text-black">
        <header className="flex items-start justify-between gap-4 border-b border-black pb-3">
          <div>
            {e.logo_path ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/empresas/${p.empresa_id}/logo${e.logo_atualizado_em ? `?v=${encodeURIComponent(e.logo_atualizado_em)}` : ""}`}
                alt={`Logo de ${e.nome_fantasia ?? e.razao_social}`}
                className="mb-1 max-h-16 max-w-[50mm] object-contain"
              />
            ) : null}
            <p className="font-bold">{e.nome_fantasia ?? e.razao_social}</p>
            {e.nome_fantasia ? <p>{e.razao_social}</p> : null}
            <p>CNPJ {formatarDocumento(e.documento)}</p>
            {endereco ? <p>{endereco}</p> : null}
            {e.telefone ? <p>{formatarTelefone(e.telefone)}</p> : null}
          </div>
          <div className="text-right">
            <p className="text-lg font-bold">PEDIDO DE COMPRA Nº {p.numero}</p>
            <p>Data: {formatarData(p.data_pedido)}</p>
            {p.previsao_entrega ? <p>Entrega combinada: {formatarData(p.previsao_entrega)}</p> : null}
            <p className="text-[0.9em]">Situação: {situacao.rotulo}</p>
          </div>
        </header>
        {e.demonstracao ? <p className="my-2 border border-black px-1 text-center font-bold">DEMONSTRAÇÃO — DADOS FICTÍCIOS</p> : null}
        <section className="my-3">
          <p className="font-bold">Fornecedor</p>
          <p>{f?.nome}</p>
          {f?.documento ? <p>CPF/CNPJ {formatarDocumento(f.documento)}</p> : null}
          <p>{[f?.contato, f?.telefone ? formatarTelefone(f.telefone) : null, f?.email].filter(Boolean).join(" · ")}</p>
        </section>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-black">
              <th className="py-1">Produto</th>
              <th className="py-1 text-right">Quantidade</th>
              <th className="py-1 text-right">Preço unitário</th>
              <th className="py-1 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.ordem} className="border-b border-black/20">
                <td className="py-1">
                  {i.descricao}
                  {Array.isArray(i.medidas) && i.medidas.length ? (
                    <span className="block text-[0.85em]">
                      {(() => {
                        const m = (i.medidas as unknown as MedidaPedido[]).map((x) => ({ comprimento_m: Number(x.comprimento_m), pecas: Number(x.pecas) }));
                        const esp = i.espessura_cm ? Number(i.espessura_cm) : null;
                        const lar = i.largura_cm ? Number(i.largura_cm) : null;
                        return `${resumoMedidas(totaisMedidas(m, esp, lar))}${esp && lar ? ` · bitola ${esp.toLocaleString("pt-BR")}×${lar.toLocaleString("pt-BR")} cm` : ""} — ${textoMedidas(m)}`;
                      })()}
                    </span>
                  ) : null}
                </td>
                <td className="py-1 text-right">
                  {formatarQuantidade(i.quantidade)} {i.unidade}
                </td>
                <td className="py-1 text-right">{formatarMoeda(i.preco_unitario)}</td>
                <td className="py-1 text-right">{formatarMoeda(i.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="ml-auto mt-2 w-64 space-y-0.5">
          <p className="flex justify-between">
            <span>Produtos</span>
            <span>{formatarMoeda(p.total_itens)}</span>
          </p>
          {Number(p.desconto) > 0 ? (
            <p className="flex justify-between">
              <span>Desconto</span>
              <span>− {formatarMoeda(p.desconto)}</span>
            </p>
          ) : null}
          {Number(p.frete) > 0 ? (
            <p className="flex justify-between">
              <span>Frete</span>
              <span>{formatarMoeda(p.frete)}</span>
            </p>
          ) : null}
          <p className="flex justify-between border-t border-black pt-1 font-bold">
            <span>Total</span>
            <span>{formatarMoeda(p.total)}</span>
          </p>
        </div>
        <section className="mt-4">
          <p className="font-bold">Pagamento</p>
          <p>{parcelas.map((x) => `${x.numero}ª ${formatarData(x.vencimento)} — ${formatarMoeda(x.valor)}`).join(" · ")}</p>
        </section>
        {p.observacao ? (
          <section className="mt-3">
            <p className="font-bold">Observações</p>
            <p className="whitespace-pre-line">{p.observacao}</p>
          </section>
        ) : null}
        <footer className="mt-12 grid grid-cols-2 gap-10 text-center text-[0.9em]">
          <p className="border-t border-black pt-1">{e.nome_fantasia ?? e.razao_social}</p>
          <p className="border-t border-black pt-1">{f?.nome} — de acordo</p>
        </footer>
      </main>
    </>
  );
}
