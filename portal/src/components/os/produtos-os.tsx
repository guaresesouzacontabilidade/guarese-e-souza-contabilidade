"use client";

import * as React from "react";
import { Loader2, Package, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Campo, Input } from "@/components/ui/form";
import { CampoDesconto } from "@/components/loja/campo-desconto";
import { Decimal, formatarMoeda, lerValorBR } from "@/lib/dinheiro";
import { buscarProdutos } from "@/lib/gestao/busca-produtos";
import { descontoEmReais, descontoParaEnvio, resumoDesconto, SEM_DESCONTO, type Desconto } from "@/lib/gestao/desconto";
import { formatarQuantidade, modoMedida, quantidadePorPecas } from "@/lib/gestao/rotulos";
import type { ProdutoCatalogoOs, ProdutoOsEntrada } from "@/lib/os/acoes";

/**
 * Produtos do estoque usados no serviço (o mesmo cadastro e as mesmas contas
 * do caixa da Loja): madeira pelas peças × comprimento, os demais pela
 * quantidade, com o preço do cadastro (pode mudar) e o desconto em R$ ou %.
 */

export interface LinhaProdutoOs {
  chave: number;
  produto: ProdutoCatalogoOs;
  pecas: string;
  comprimento: string;
  quantidade: string;
  preco: string;
  desconto: Desconto;
}

/** Produto já gravado na OS (para editar). */
export interface ProdutoOsInicial {
  produto_id: string;
  codigo: string;
  descricao: string;
  unidade: string;
  pecas: number | string | null;
  comprimento_m: number | string | null;
  quantidade: number | string;
  preco_unitario: number | string;
  desconto: number | string;
}

const ler = (t: string) => lerValorBR(t) ?? new Decimal(0);
const BR = (v: number | string) => formatarMoeda(v, { semSimbolo: true });

export function quantidadeDaLinhaOs(l: LinhaProdutoOs): Decimal | null {
  if (modoMedida(l.produto) !== "direto") return quantidadePorPecas(l.produto, ler(l.pecas), l.comprimento ? ler(l.comprimento) : null);
  const q = lerValorBR(l.quantidade);
  return q && q.gt(0) ? q.toDecimalPlaces(4) : null;
}

export function brutoDaLinhaOs(l: LinhaProdutoOs): Decimal {
  const q = quantidadeDaLinhaOs(l);
  return q ? q.times(ler(l.preco)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP) : new Decimal(0);
}

export function totalDaLinhaOs(l: LinhaProdutoOs): Decimal {
  const bruto = brutoDaLinhaOs(l);
  return bruto.minus(descontoEmReais(bruto, l.desconto));
}

/** Problema que impede salvar (quantidade ou desconto). */
export function problemaProdutosOs(linhas: LinhaProdutoOs[]): string | null {
  for (const l of linhas) {
    if (!quantidadeDaLinhaOs(l)) return `Informe a quantidade de ${l.produto.descricao}.`;
    const r = resumoDesconto(brutoDaLinhaOs(l), l.desconto);
    if (r?.erro) return `Revise o desconto de ${l.produto.descricao}: ${r.texto}.`;
  }
  return null;
}

export function produtosParaEnvio(linhas: LinhaProdutoOs[]): ProdutoOsEntrada[] {
  return linhas.map((l) => {
    const medida = modoMedida(l.produto) !== "direto";
    return {
      produto_id: l.produto.id,
      pecas: medida ? l.pecas : "",
      comprimento_m: medida ? l.comprimento : "",
      quantidade: medida ? "" : l.quantidade,
      preco_unitario: l.preco,
      desconto: descontoParaEnvio(brutoDaLinhaOs(l), l.desconto),
    };
  });
}

/** Linhas a partir do que está gravado (o catálogo completa as medidas do produto). */
export function linhasIniciaisOs(produtos: ProdutoOsInicial[], catalogo: ProdutoCatalogoOs[]): LinhaProdutoOs[] {
  const porId = new Map(catalogo.map((p) => [p.id, p]));
  return produtos.map((p, i) => {
    const produto: ProdutoCatalogoOs = porId.get(p.produto_id) ?? {
      id: p.produto_id,
      codigo: p.codigo,
      descricao: p.descricao,
      unidade: p.unidade,
      gtin: null,
      grupo: null,
      valor_unitario: String(p.preco_unitario),
      estoque_atual: "0",
      controla_estoque: false,
      espessura_cm: null,
      largura_cm: null,
      comprimento_m: null,
    };
    const medida = modoMedida(produto) !== "direto" && p.pecas != null;
    return {
      chave: i + 1,
      produto,
      pecas: medida ? formatarQuantidade(p.pecas, 3) : "",
      comprimento: medida && p.comprimento_m != null ? formatarQuantidade(p.comprimento_m, 3) : "",
      quantidade: medida ? "" : formatarQuantidade(p.quantidade),
      preco: BR(p.preco_unitario),
      desconto: Number(p.desconto) ? { modo: "reais", texto: BR(p.desconto) } : SEM_DESCONTO,
    };
  });
}

const un = (u: string) => u.toLowerCase();

export function ProdutosOs({
  linhas,
  setLinhas,
  catalogo,
  carregando,
}: {
  linhas: LinhaProdutoOs[];
  setLinhas: React.Dispatch<React.SetStateAction<LinhaProdutoOs[]>>;
  catalogo: ProdutoCatalogoOs[] | null;
  carregando: boolean;
}) {
  const [busca, setBusca] = React.useState("");
  const seq = React.useRef(1000);
  const { itens: achados } = React.useMemo(() => buscarProdutos(catalogo ?? [], busca, 8), [catalogo, busca]);
  const mudar = (chave: number, campo: Partial<LinhaProdutoOs>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...campo } : l)));

  function adicionar(p: ProdutoCatalogoOs) {
    const medida = modoMedida(p) !== "direto";
    setLinhas((ls) => [
      ...ls,
      {
        chave: seq.current++,
        produto: p,
        pecas: medida ? "1" : "",
        comprimento: medida && p.comprimento_m ? formatarQuantidade(p.comprimento_m, 3) : "",
        quantidade: medida ? "" : "1",
        preco: p.valor_unitario != null ? BR(p.valor_unitario) : "",
        desconto: SEM_DESCONTO,
      },
    ]);
    setBusca("");
  }

  if (catalogo && !catalogo.length && !linhas.length) return null;

  return (
    <section className="space-y-3" aria-labelledby="os-produtos-titulo">
      <h3 id="os-produtos-titulo" className="flex items-center gap-2 text-sm font-semibold">
        <Package className="size-4" aria-hidden /> Produtos usados <span className="font-normal text-muted-foreground">(do estoque da Loja; saem do estoque quando a OS é entregue)</span>
      </h3>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          aria-label="Buscar produto para a OS"
          className="pl-9"
          placeholder={carregando ? "Carregando os produtos..." : "Buscar produto pelo nome, código ou código de barras"}
          value={busca}
          disabled={carregando || !catalogo}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (achados[0]) adicionar(achados[0]);
            }
          }}
        />
        {carregando ? <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" /> : null}
        {busca.trim() && achados.length ? (
          <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-card p-1 shadow-lg" role="listbox" aria-label="Produtos encontrados">
            {achados.map((p) => (
              <li key={p.id}>
                <button type="button" role="option" aria-selected="false" onClick={() => adicionar(p)} className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{p.descricao}</span>
                    <span className="text-xs text-muted-foreground">
                      Cód. {p.codigo}
                      {p.controla_estoque ? ` · estoque ${formatarQuantidade(p.estoque_atual)} ${un(p.unidade)}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 numero text-sm">
                    {p.valor_unitario != null ? formatarMoeda(p.valor_unitario) : "—"}/{un(p.unidade)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : busca.trim() && !carregando ? (
          <p className="mt-1 text-xs text-muted-foreground">Nenhum produto com esse nome ou código.</p>
        ) : null}
      </div>
      {linhas.length ? (
        <ul className="space-y-2" aria-label="Produtos da OS">
          {linhas.map((l) => {
            const modo = modoMedida(l.produto);
            const q = quantidadeDaLinhaOs(l);
            const acima = l.produto.controla_estoque && q && q.gt(new Decimal(l.produto.estoque_atual || 0));
            return (
              <li key={l.chave} className="rounded-lg border border-border p-2" data-testid="linha-produto-os">
                <div className="mb-1 flex items-start justify-between gap-2">
                  <p className="min-w-0 text-sm">
                    <span className="font-medium">{l.produto.descricao}</span>
                    <span className="block text-xs text-muted-foreground">
                      Cód. {l.produto.codigo} · preço por {un(l.produto.unidade)}
                      {modo !== "direto" && q ? ` · ${formatarQuantidade(q)} ${un(l.produto.unidade)}` : ""}
                      {acima ? <span className="text-alerta"> · acima do estoque ({formatarQuantidade(l.produto.estoque_atual)})</span> : null}
                    </span>
                  </p>
                  <Button type="button" variante="fantasma" tamanho="iconeSm" onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))} aria-label={`Tirar ${l.produto.descricao}`}>
                    <Trash2 />
                  </Button>
                </div>
                <div className="grid grid-cols-2 items-start gap-2 sm:grid-cols-4">
                  {modo === "direto" ? (
                    <Campo rotulo={`Quantidade (${un(l.produto.unidade)})`} htmlFor={`osp-q-${l.chave}`}>
                      <Input id={`osp-q-${l.chave}`} inputMode="decimal" value={l.quantidade} onChange={(e) => mudar(l.chave, { quantidade: e.target.value })} />
                    </Campo>
                  ) : (
                    <>
                      <Campo rotulo="Peças" htmlFor={`osp-p-${l.chave}`}>
                        <Input id={`osp-p-${l.chave}`} inputMode="decimal" value={l.pecas} onChange={(e) => mudar(l.chave, { pecas: e.target.value })} />
                      </Campo>
                      <Campo rotulo="Comprimento (m)" htmlFor={`osp-c-${l.chave}`}>
                        <Input id={`osp-c-${l.chave}`} inputMode="decimal" value={l.comprimento} onChange={(e) => mudar(l.chave, { comprimento: e.target.value })} />
                      </Campo>
                    </>
                  )}
                  <Campo rotulo={`Preço por ${un(l.produto.unidade)}`} htmlFor={`osp-v-${l.chave}`}>
                    <Input id={`osp-v-${l.chave}`} inputMode="decimal" value={l.preco} onChange={(e) => mudar(l.chave, { preco: e.target.value })} />
                  </Campo>
                  <Campo rotulo="Desconto" htmlFor={`osp-d-${l.chave}`}>
                    <CampoDesconto id={`osp-d-${l.chave}`} valor={l.desconto} base={brutoDaLinhaOs(l)} aoMudar={(d) => mudar(l.chave, { desconto: d })} />
                  </Campo>
                </div>
                <p className="mt-1 text-right text-sm font-semibold numero">{formatarMoeda(totalDaLinhaOs(l))}</p>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
