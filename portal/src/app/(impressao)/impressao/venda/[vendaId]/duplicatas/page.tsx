import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { obterSessao } from "@/lib/auth/sessao";
import { BotaoImprimir } from "@/components/loja/acoes-venda";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData, formatarDocumento } from "@/lib/formatos";
import { duplicatasDaVenda, enderecoEmLinha, textoAceite, totalAPrazo } from "@/lib/gestao/duplicatas";

export const metadata: Metadata = { title: "Duplicatas" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Duplicatas da venda a prazo (uma por parcela), em folha A4, para o cliente
 * assinar o aceite. Vão junto com o termo de confirmação de entrega.
 */
export default async function Duplicatas({ params }: PageProps<"/impressao/venda/[vendaId]/duplicatas">) {
  const { vendaId } = await params;
  if (!UUID.test(vendaId)) notFound();
  const s = await obterSessao();
  if (!s) notFound();
  const { data: v } = await s.supabase
    .from("vendas")
    .select("id, empresa_id, tipo, numero, status, data, cliente_id, cliente_nome, cliente_documento, venda_pagamentos(id, forma, valor, parcelas, primeiro_vencimento, intervalo_dias)")
    .eq("id", vendaId)
    .maybeSingle();
  if (!v || v.tipo !== "venda") notFound();
  const duplicatas = duplicatasDaVenda(v.numero, v.venda_pagamentos ?? []);
  if (!duplicatas.length) notFound();

  const [{ data: e }, { data: cli }] = await Promise.all([
    s.supabase.from("empresas").select("razao_social, nome_fantasia, documento, inscricao_estadual, logradouro, numero, complemento, bairro, cidade, uf, cep, demonstracao").eq("id", v.empresa_id).maybeSingle(),
    v.cliente_id
      ? s.supabase.from("contrapartes").select("nome, documento, inscricao_estadual, logradouro, numero, complemento, bairro, cep, municipio_ibge").eq("id", v.cliente_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!e) notFound();
  const { data: mun } = cli?.municipio_ibge ? await s.supabase.from("municipios").select("nome, uf").eq("ibge", cli.municipio_ibge).maybeSingle() : { data: null };

  const praca = [e.cidade, e.uf].filter(Boolean).join("/") || "sede do emitente";
  const enderecoEmitente = enderecoEmLinha(e);
  const enderecoComprador = cli ? enderecoEmLinha({ ...cli, cidade: mun?.nome, uf: mun?.uf }) : "";
  const docComprador = cli?.documento ?? v.cliente_documento;
  const nomeComprador = cli?.nome ?? v.cliente_nome ?? "—";
  const fatura = totalAPrazo(v.venda_pagamentos ?? []);
  const cancelada = v.status === "cancelada";

  return (
    <>
      <style>{`@page { size: A4; margin: 12mm; } @media print { body { background: #fff !important; } }`}</style>
      <div className="nao-imprimir sticky top-0 z-10 flex flex-wrap items-center justify-center gap-2 border-b border-black/10 bg-white/95 p-3 text-sm">
        <BotaoImprimir rotulo={duplicatas.length > 1 ? `Imprimir ${duplicatas.length} duplicatas` : "Imprimir duplicata"} />
        <a href={`/impressao/venda/${v.id}?formato=a4`} className="rounded-md border border-black/20 px-3 py-2 hover:bg-black/5">
          Termo de entrega
        </a>
      </div>
      <main className="mx-auto max-w-[186mm] space-y-5 bg-white p-3 text-[12px] leading-snug text-black">
        {duplicatas.map((d) => (
          <section key={d.numero} className="break-inside-avoid border-2 border-black" data-testid="duplicata">
            {cancelada || e.demonstracao ? (
              <p className="border-b border-black bg-black px-2 py-1 text-center text-[11px] font-bold text-white">
                {cancelada ? "VENDA CANCELADA — ESTA DUPLICATA NÃO TEM VALOR" : "DEMONSTRAÇÃO — DADOS FICTÍCIOS"}
              </p>
            ) : null}
            <div className="grid grid-cols-[1.6fr_1fr_1fr_1fr] border-b border-black">
              <div className="border-r border-black p-2">
                <p className="text-[17px] font-bold tracking-wide">DUPLICATA MERCANTIL</p>
                <p className="text-[10px]">Lei nº 5.474/1968</p>
              </div>
              <Caixa rotulo="Nº de ordem" valor={d.numero} forte />
              <Caixa rotulo="Data de emissão" valor={formatarData(v.data)} />
              <Caixa rotulo="Vencimento" valor={formatarData(d.vencimento)} forte ultima />
            </div>
            <div className="grid grid-cols-4 border-b border-black">
              <Caixa rotulo="Fatura (venda) nº" valor={String(v.numero)} />
              <Caixa rotulo="Valor da fatura a prazo" valor={formatarMoeda(fatura)} />
              <Caixa rotulo="Parcela" valor={`${d.ordem} de ${d.total}`} />
              <Caixa rotulo="Valor desta duplicata" valor={formatarMoeda(d.valor)} forte ultima />
            </div>
            <div className="border-b border-black p-2">
              <p className="text-[10px] font-bold uppercase">Emitente (vendedor)</p>
              <p className="font-bold">{e.razao_social}</p>
              <p>
                CNPJ {formatarDocumento(e.documento)}
                {e.inscricao_estadual ? ` · IE ${e.inscricao_estadual}` : ""}
              </p>
              {enderecoEmitente ? <p>{enderecoEmitente}</p> : null}
            </div>
            <div className="border-b border-black p-2">
              <p className="text-[10px] font-bold uppercase">Sacado (comprador)</p>
              <p className="font-bold">{nomeComprador}</p>
              <p>
                {docComprador ? `CPF/CNPJ ${formatarDocumento(docComprador)}` : "CPF/CNPJ: ______________________"}
                {cli?.inscricao_estadual ? ` · IE ${cli.inscricao_estadual}` : ""}
              </p>
              <p>{enderecoComprador || "Endereço: ______________________________________________"}</p>
            </div>
            <div className="grid grid-cols-[1fr_2.4fr] border-b border-black">
              <Caixa rotulo="Praça de pagamento" valor={praca} />
              <div className="p-2">
                <p className="text-[10px] font-bold uppercase">Valor por extenso</p>
                <p className="font-bold">({d.extenso})</p>
              </div>
            </div>
            <div className="p-2">
              <p>{textoAceite(e.razao_social, praca)}</p>
              <div className="mt-9 grid grid-cols-2 gap-8">
                <div>
                  <p className="border-t border-black pt-1 text-center">Assinatura do sacado (aceite)</p>
                  <p className="mt-2">Data do aceite: ____/____/________</p>
                </div>
                <div>
                  <p className="border-t border-black pt-1 text-center">Assinatura do emitente</p>
                  <p className="mt-2 text-center">{e.razao_social}</p>
                </div>
              </div>
              <p className="mt-3 text-[10px]">
                Duplicata da venda nº {v.numero}, de {formatarData(v.data)}. Acompanha o termo de confirmação de entrega de mercadoria assinado pelo comprador.
              </p>
            </div>
          </section>
        ))}
      </main>
    </>
  );
}

function Caixa({ rotulo, valor, forte, ultima }: { rotulo: string; valor: string; forte?: boolean; ultima?: boolean }) {
  return (
    <div className={`p-2 ${ultima ? "" : "border-r border-black"}`}>
      <p className="text-[10px] font-bold uppercase">{rotulo}</p>
      <p className={forte ? "text-[15px] font-bold" : ""}>{valor}</p>
    </div>
  );
}
