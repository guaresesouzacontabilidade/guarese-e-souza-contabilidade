"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Ruler, Search, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Campo, Input, Select, Textarea } from "@/components/ui/form";
import { Alerta } from "@/components/ui/feedback";
import { CampoValor } from "@/components/ui/campo-valor";
import { buscarProdutos } from "@/lib/gestao/busca-produtos";
import {
  lerNumero,
  medidaDaUnidade,
  parcelasPedido,
  quantidadePelasMedidas,
  resumoMedidas,
  somarDias,
  totaisMedidas,
  totaisPedido,
  type MedidaPedido,
} from "@/lib/gestao/compras";
import { GradeMedidas } from "@/components/loja/grade-medidas";
import { salvarPedidoCompra } from "@/lib/gestao/acoes-compras";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";

export interface ProdutoCompra {
  id: string;
  codigo: string;
  descricao: string;
  unidade: string;
  gtin: string | null;
  grupo: string | null;
  /** Último custo de compra (só para sugerir o preço). */
  custo: number | null;
  /** Bitola (cm): do cadastro ou lida do nome ("5x14"). */
  espessura: number | null;
  largura: number | null;
  bitolaDoNome: boolean;
  /** Grade de comprimentos (m) do produto, para lançar por medidas. */
  comprimentos: number[] | null;
}

export interface FornecedorCompra {
  id: string;
  nome: string;
  prazo: number | null;
}

export interface PedidoCompraInicial {
  id: string | null;
  fornecedor_id: string;
  previsao_entrega: string;
  primeiro_vencimento: string;
  parcelas: number;
  intervalo_dias: number;
  frete: string;
  desconto: string;
  observacao: string;
  itens: {
    produto_id: string;
    quantidade: string;
    preco_unitario: string;
    medidas?: MedidaPedido[] | null;
    espessura_cm?: string;
    largura_cm?: string;
  }[];
}

interface Linha {
  chave: number;
  produto: ProdutoCompra;
  quantidade: string;
  preco: string;
  /** Lançado por medidas (peças de cada comprimento): a quantidade sai delas. */
  medidas: MedidaPedido[] | null;
  espessura: string;
  largura: string;
}

function numBitola(v: string) {
  const n = Number(v.replace(",", "."));
  return v && Number.isFinite(n) && n > 0 ? n : null;
}

/** Quantidade da linha (texto com ponto): a digitada ou a calculada pelas medidas. */
function quantidadeDaLinha(l: Linha) {
  if (!l.medidas) return l.quantidade;
  const q = quantidadePelasMedidas(l.produto.unidade, totaisMedidas(l.medidas, numBitola(l.espessura), numBitola(l.largura)));
  return q ? q.toString() : "0";
}

function unidadeTexto(unidade: string) {
  const tipo = medidaDaUnidade(unidade);
  return tipo === "m3" ? "m³" : tipo === "metros" ? "m" : unidade;
}

function numeroBR(v: string | number) {
  const d = lerNumero(v);
  if (!d) return "";
  return d.toDecimalPlaces(4).toString().replace(".", ",");
}

/** Formulário do pedido de compra (novo ou ajuste de um que aguarda aprovação/foi reprovado). */
export function FormPedidoCompra({
  empresaId,
  fornecedores,
  produtos,
  inicial,
  hoje,
  podeGuardarGrade = false,
}: {
  empresaId: string;
  fornecedores: FornecedorCompra[];
  produtos: ProdutoCompra[];
  inicial: PedidoCompraInicial;
  hoje: string;
  /** Quem gerencia a loja pode guardar a grade de comprimentos no produto. */
  podeGuardarGrade?: boolean;
}) {
  const router = useRouter();
  const porId = React.useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos]);
  // Chaves das linhas: as iniciais usam a posição; as novas continuam depois delas
  const seq = React.useRef(inicial.itens.length);
  const [fornecedor, setFornecedor] = React.useState(inicial.fornecedor_id);
  const [linhas, setLinhas] = React.useState<Linha[]>(() =>
    inicial.itens.flatMap((i, idx) => {
      const produto = porId.get(i.produto_id);
      return produto
        ? [
            {
              chave: idx,
              produto,
              quantidade: numeroBR(i.quantidade),
              preco: numeroBR(i.preco_unitario),
              medidas: i.medidas?.length ? i.medidas : null,
              espessura: i.espessura_cm ? numeroBR(i.espessura_cm) : "",
              largura: i.largura_cm ? numeroBR(i.largura_cm) : "",
            },
          ]
        : [];
    }),
  );
  const [busca, setBusca] = React.useState("");
  const [frete, setFrete] = React.useState(inicial.frete);
  const [desconto, setDesconto] = React.useState(inicial.desconto);
  const [parcelas, setParcelas] = React.useState(String(inicial.parcelas));
  const [intervalo, setIntervalo] = React.useState(String(inicial.intervalo_dias));
  const [vencimento, setVencimento] = React.useState(inicial.primeiro_vencimento);
  const [previsao, setPrevisao] = React.useState(inicial.previsao_entrega);
  const [observacao, setObservacao] = React.useState(inicial.observacao);
  const [erros, setErros] = React.useState<Record<string, string[] | undefined>>({});
  const [pendente, iniciar] = React.useTransition();
  const [medindo, setMedindo] = React.useState<number | null>(null);
  const [grades, setGrades] = React.useState<Record<string, number[]>>({});
  const linhaMedindo = linhas.find((l) => l.chave === medindo) ?? null;

  const achados = React.useMemo(() => (busca.trim() ? buscarProdutos(produtos, busca, 12).itens : []), [busca, produtos]);
  const totais = totaisPedido(
    linhas.map((l) => ({ quantidade: quantidadeDaLinha(l), preco_unitario: l.preco })),
    frete,
    desconto,
  );
  const listaParcelas = vencimento && !totais.total.isNegative() ? parcelasPedido(totais.total, Number(parcelas) || 1, vencimento, Number(intervalo) || 30) : [];

  function escolherFornecedor(id: string) {
    setFornecedor(id);
    // Primeira parcela pelo prazo do fornecedor (quando o pedido é novo)
    const f = fornecedores.find((x) => x.id === id);
    if (!inicial.id && f?.prazo) setVencimento(somarDias(hoje, f.prazo));
  }

  function incluir(p: ProdutoCompra) {
    setBusca("");
    setLinhas((ls) => {
      if (ls.some((l) => l.produto.id === p.id)) {
        toast.info(`${p.descricao} já está no pedido.`);
        return ls;
      }
      return [
        ...ls,
        { chave: seq.current++, produto: p, quantidade: "1", preco: p.custo ? numeroBR(p.custo) : "", medidas: null, espessura: "", largura: "" },
      ];
    });
  }

  function mudar(chave: number, campo: "quantidade" | "preco", valor: string) {
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, [campo]: valor } : l)));
  }

  function enviar() {
    iniciar(async () => {
      const r = await salvarPedidoCompra(empresaId, {
        id: inicial.id,
        fornecedor_id: fornecedor,
        previsao_entrega: previsao,
        primeiro_vencimento: vencimento,
        parcelas,
        intervalo_dias: intervalo,
        frete,
        desconto,
        observacao,
        itens: linhas.map((l) => ({
          produto_id: l.produto.id,
          quantidade: l.quantidade,
          preco_unitario: l.preco,
          medidas: l.medidas,
          espessura_cm: l.medidas ? l.espessura : undefined,
          largura_cm: l.medidas ? l.largura : undefined,
        })),
      });
      if (r.ok && r.dados) {
        toast.success(r.mensagem ?? "Pedido salvo.");
        router.push(`/e/${empresaId}/loja/compras/${r.dados.id}`);
        router.refresh();
      } else {
        setErros(r.erros ?? {});
        toast.error(r.mensagem ?? "Não foi possível salvar o pedido.");
      }
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem] [&>*]:min-w-0">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Fornecedor</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            <Campo rotulo="Fornecedor" htmlFor="pc-fornecedor" obrigatorio erro={erros.fornecedor_id} className="sm:col-span-2">
              <Select id="pc-fornecedor" value={fornecedor} onChange={(e) => escolherFornecedor(e.target.value)}>
                <option value="">Escolha o fornecedor</option>
                {fornecedores.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
              </Select>
            </Campo>
            {fornecedores.length === 0 ? (
              <Alerta tom="info" className="sm:col-span-2">
                Nenhum fornecedor cadastrado.{" "}
                <Link href={`/e/${empresaId}/loja/fornecedores`} className="underline">
                  Cadastre em Fornecedores
                </Link>{" "}
                (ou traga das notas de compra).
              </Alerta>
            ) : null}
            <Campo rotulo="Entrega combinada" htmlFor="pc-previsao" erro={erros.previsao_entrega}>
              <Input id="pc-previsao" type="date" value={previsao} onChange={(e) => setPrevisao(e.target.value)} />
            </Campo>
            <Campo rotulo="Observação" htmlFor="pc-obs" ajuda="Ex.: nº do orçamento, vendedor, condições." className="sm:col-span-2">
              <Textarea id="pc-obs" rows={2} maxLength={1000} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
            </Campo>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Produtos</CardTitle>
            <CardDescription>O preço já vem com o último custo de compra; ajuste para o combinado com o fornecedor.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Buscar produto para incluir"
                placeholder="Buscar produto pelo nome ou código"
                className="pl-9"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (achados[0]) incluir(achados[0]);
                  }
                }}
              />
              {achados.length ? (
                <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-border bg-card shadow-lg" role="listbox">
                  {achados.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                        onClick={() => incluir(p)}
                      >
                        <span className="min-w-0 truncate">
                          {p.descricao} <span className="text-xs text-muted-foreground">({p.codigo})</span>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{p.custo ? formatarMoeda(p.custo) : p.unidade}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : busca.trim() ? (
                <p className="mt-1 text-xs text-muted-foreground">Nenhum produto com esse nome. Cadastre em Produtos e estoque.</p>
              ) : null}
            </div>
            {erros.itens ? <Alerta tom="perigo">{erros.itens[0]}</Alerta> : null}
            {linhas.length === 0 ? (
              <p className="rounded-md border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                Busque e inclua os produtos do orçamento.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border" aria-label="Produtos do pedido">
                {linhas.map((l) => {
                  const q = lerNumero(quantidadeDaLinha(l));
                  const p = lerNumero(l.preco);
                  const total = q && p ? q.times(p).toDecimalPlaces(2) : null;
                  const tm = l.medidas ? totaisMedidas(l.medidas, numBitola(l.espessura), numBitola(l.largura)) : null;
                  return (
                    <li key={l.chave} className="grid gap-2 p-3 sm:grid-cols-[1fr_7rem_9rem_7rem_auto] sm:items-end" data-testid="item-pedido">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{l.produto.descricao}</p>
                        <p className="text-xs text-muted-foreground">
                          {l.produto.codigo} · {l.produto.unidade}
                        </p>
                        {tm ? (
                          <p className="text-xs text-muted-foreground" data-testid="resumo-medidas-item">
                            {resumoMedidas(tm)}
                            {l.espessura && l.largura ? ` · bitola ${l.espessura}×${l.largura} cm` : ""}
                          </p>
                        ) : null}
                        <Button type="button" variante="link" tamanho="sm" className="h-auto px-0 text-xs" onClick={() => setMedindo(l.chave)}>
                          <Ruler className="size-3.5" /> {l.medidas ? "Editar medidas" : "Lançar por medidas"}
                        </Button>
                      </div>
                      {l.medidas ? (
                        <div className="space-y-1.5">
                          <span className="text-sm font-medium">Quantidade</span>
                          <p className="flex h-10 items-center rounded-lg border border-border bg-muted px-3 text-sm tabular-nums" data-testid="quantidade-medidas">
                            {q ? `${q.toNumber().toLocaleString("pt-BR", { maximumFractionDigits: 4 })} ${unidadeTexto(l.produto.unidade)}` : "—"}
                          </p>
                        </div>
                      ) : (
                        <Campo rotulo="Quantidade" htmlFor={`pc-q-${l.chave}`}>
                          <Input
                            id={`pc-q-${l.chave}`}
                            inputMode="decimal"
                            value={l.quantidade}
                            onChange={(e) => mudar(l.chave, "quantidade", e.target.value.replace(/[^\d.,]/g, ""))}
                          />
                        </Campo>
                      )}
                      <Campo rotulo={l.medidas ? `Preço por ${unidadeTexto(l.produto.unidade)}` : "Preço unitário"} htmlFor={`pc-p-${l.chave}`}>
                        <CampoValor id={`pc-p-${l.chave}`} valorInicial={l.preco ? lerNumero(l.preco)?.toString() : ""} aoMudar={(v) => mudar(l.chave, "preco", v)} />
                      </Campo>
                      <div className="text-sm sm:pb-2 sm:text-right">
                        <span className="text-xs text-muted-foreground sm:hidden">Total: </span>
                        <span className="tabular-nums">{total ? formatarMoeda(total.toString()) : "—"}</span>
                      </div>
                      <Button
                        variante="fantasma"
                        tamanho="sm"
                        aria-label={`Tirar ${l.produto.descricao}`}
                        onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
        {linhaMedindo ? (
          <GradeMedidas
            key={linhaMedindo.chave}
            aberto
            aoFechar={() => setMedindo(null)}
            empresaId={empresaId}
            produto={{
              id: linhaMedindo.produto.id,
              descricao: linhaMedindo.produto.descricao,
              unidade: linhaMedindo.produto.unidade,
              espessura: linhaMedindo.produto.espessura,
              largura: linhaMedindo.produto.largura,
              bitolaDoNome: linhaMedindo.produto.bitolaDoNome,
              comprimentos: grades[linhaMedindo.produto.id] ?? linhaMedindo.produto.comprimentos,
            }}
            inicial={linhaMedindo.medidas ? { medidas: linhaMedindo.medidas, espessura: linhaMedindo.espessura, largura: linhaMedindo.largura } : null}
            podeGuardarGrade={podeGuardarGrade}
            aoGuardarGrade={(c) => setGrades((g) => ({ ...g, [linhaMedindo.produto.id]: c }))}
            aoConfirmar={(r) =>
              setLinhas((ls) =>
                ls.map((x) =>
                  x.chave === linhaMedindo.chave
                    ? r
                      ? { ...x, medidas: r.medidas, espessura: r.espessura, largura: r.largura }
                      : { ...x, medidas: null, espessura: "", largura: "" }
                    : x,
                ),
              )
            }
          />
        ) : null}
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Pagamento</CardTitle>
            <CardDescription>Aprovado, o pedido vira estas parcelas no contas a pagar.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
              <Campo rotulo="Frete" htmlFor="pc-frete" erro={erros.frete}>
                <CampoValor id="pc-frete" valorInicial={inicial.frete || ""} aoMudar={setFrete} />
              </Campo>
              <Campo rotulo="Desconto" htmlFor="pc-desconto" erro={erros.desconto}>
                <CampoValor id="pc-desconto" valorInicial={inicial.desconto || ""} aoMudar={setDesconto} />
              </Campo>
              <Campo rotulo="Parcelas" htmlFor="pc-parcelas" erro={erros.parcelas}>
                <Input id="pc-parcelas" type="number" min={1} max={24} value={parcelas} onChange={(e) => setParcelas(e.target.value)} />
              </Campo>
              <Campo rotulo="A cada (dias)" htmlFor="pc-intervalo" erro={erros.intervalo_dias}>
                <Input id="pc-intervalo" type="number" min={1} max={90} value={intervalo} onChange={(e) => setIntervalo(e.target.value)} />
              </Campo>
              <Campo rotulo="1º vencimento" htmlFor="pc-venc" obrigatorio erro={erros.primeiro_vencimento} className="col-span-2">
                <Input id="pc-venc" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
              </Campo>
            </div>
            <dl className="space-y-1 border-t border-border pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Produtos</dt>
                <dd className="tabular-nums">{formatarMoeda(totais.produtos.toString())}</dd>
              </div>
              {totais.desconto.gt(0) ? (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Desconto</dt>
                  <dd className="tabular-nums">− {formatarMoeda(totais.desconto.toString())}</dd>
                </div>
              ) : null}
              {totais.frete.gt(0) ? (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Frete</dt>
                  <dd className="tabular-nums">{formatarMoeda(totais.frete.toString())}</dd>
                </div>
              ) : null}
              <div className="flex justify-between text-base font-semibold">
                <dt>Total</dt>
                <dd className="tabular-nums" data-testid="total-pedido">
                  {formatarMoeda(totais.total.toString())}
                </dd>
              </div>
            </dl>
            {listaParcelas.length > 1 ? (
              <ul className="space-y-0.5 text-xs text-muted-foreground" aria-label="Parcelas previstas">
                {listaParcelas.map((p) => (
                  <li key={p.numero} className="flex justify-between">
                    <span>
                      {p.numero}ª — {formatarData(p.vencimento)}
                    </span>
                    <span className="tabular-nums">{formatarMoeda(p.valor.toString())}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <Button className="w-full" onClick={enviar} disabled={pendente || !linhas.length || !fornecedor}>
              {pendente ? <Loader2 className="animate-spin" /> : <Send />} Enviar para aprovação
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
