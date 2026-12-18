"use client";

import * as React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Campo, Checkbox, Input } from "@/components/ui/form";
import { Alerta } from "@/components/ui/feedback";
import {
  COMPRIMENTOS_PADRAO,
  medidaDaUnidade,
  quantidadePelasMedidas,
  resumoMedidas,
  totaisMedidas,
  type MedidaPedido,
} from "@/lib/gestao/compras";
import { salvarComprimentosProduto } from "@/lib/gestao/acoes-compras";

export interface ProdutoMedidas {
  id: string;
  descricao: string;
  unidade: string;
  espessura: number | null;
  largura: number | null;
  /** A bitola veio do nome do produto (não do cadastro). */
  bitolaDoNome?: boolean;
  comprimentos: number[] | null;
}

export interface ResultadoMedidas {
  medidas: MedidaPedido[];
  espessura: string;
  largura: string;
}

function lerNum(v: string) {
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

function rotuloComp(c: number) {
  return `${c.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
}

function unidadeTexto(unidade: string) {
  const tipo = medidaDaUnidade(unidade);
  return tipo === "m3" ? "m³" : tipo === "metros" ? "m" : unidade;
}

/**
 * Grade de comprimentos do item do pedido de compra: as peças de cada
 * comprimento (como no romaneio). Soma peças, metros lineares e m³ pela bitola;
 * a quantidade do item segue a unidade do produto (o banco confere de novo).
 */
export function GradeMedidas({
  aberto,
  aoFechar,
  empresaId,
  produto,
  inicial,
  podeGuardarGrade,
  aoConfirmar,
  aoGuardarGrade,
}: {
  aberto: boolean;
  aoFechar: () => void;
  empresaId: string;
  produto: ProdutoMedidas;
  inicial: ResultadoMedidas | null;
  podeGuardarGrade: boolean;
  aoConfirmar: (r: ResultadoMedidas | null) => void;
  aoGuardarGrade: (comprimentos: number[]) => void;
}) {
  const gradeProduto = produto.comprimentos?.length ? produto.comprimentos : null;
  const [comprimentos, setComprimentos] = React.useState<number[]>(() => {
    const base = new Set<number>(gradeProduto ?? COMPRIMENTOS_PADRAO);
    for (const m of inicial?.medidas ?? []) base.add(m.comprimento_m);
    return [...base].sort((a, b) => a - b);
  });
  const [pecas, setPecas] = React.useState<Record<string, string>>(() =>
    Object.fromEntries((inicial?.medidas ?? []).map((m) => [String(m.comprimento_m), String(m.pecas)])),
  );
  const [espessura, setEspessura] = React.useState(inicial?.espessura ?? (produto.espessura ? String(produto.espessura).replace(".", ",") : ""));
  const [largura, setLargura] = React.useState(inicial?.largura ?? (produto.largura ? String(produto.largura).replace(".", ",") : ""));
  const [novo, setNovo] = React.useState("");
  const [guardar, setGuardar] = React.useState(!gradeProduto);
  const [salvando, iniciar] = React.useTransition();

  const medidas: MedidaPedido[] = comprimentos
    .map((c) => ({ comprimento_m: c, pecas: Number(pecas[String(c)] || 0) }))
    .filter((m) => Number.isInteger(m.pecas) && m.pecas > 0);
  const pecaInvalida = comprimentos.some((c) => {
    const v = pecas[String(c)];
    return v !== undefined && v !== "" && !/^\d+$/.test(v);
  });
  const esp = espessura ? lerNum(espessura) : null;
  const lar = largura ? lerNum(largura) : null;
  const bitolaOk = esp !== null && lar !== null && esp > 0 && lar > 0 && !Number.isNaN(esp) && !Number.isNaN(lar);
  const totais = totaisMedidas(medidas, bitolaOk ? esp : null, bitolaOk ? lar : null);
  const quantidade = quantidadePelasMedidas(produto.unidade, totais);
  const tipo = medidaDaUnidade(produto.unidade);
  const faltaBitola = tipo === "m3" && !bitolaOk;
  const gradeMudou = JSON.stringify(comprimentos) !== JSON.stringify(gradeProduto ?? []);

  function adicionar() {
    const c = Math.round(lerNum(novo) * 100) / 100;
    if (!(c >= 0.1 && c <= 30)) {
      toast.error("Informe o comprimento em metros (de 0,10 a 30).");
      return;
    }
    setComprimentos((cs) => [...new Set([...cs, c])].sort((a, b) => a - b));
    setNovo("");
  }

  function tirar(c: number) {
    setComprimentos((cs) => cs.filter((x) => x !== c));
    setPecas((p) => {
      const n = { ...p };
      delete n[String(c)];
      return n;
    });
  }

  function confirmar() {
    if (!medidas.length) {
      toast.error("Digite as peças de ao menos um comprimento.");
      return;
    }
    iniciar(async () => {
      if (guardar && podeGuardarGrade && gradeMudou) {
        const r = await salvarComprimentosProduto(empresaId, produto.id, comprimentos);
        if (r.ok && r.dados) aoGuardarGrade(r.dados.comprimentos);
        else toast.error(r.mensagem ?? "Não foi possível guardar a grade no produto.");
      }
      aoConfirmar({ medidas, espessura: bitolaOk ? espessura : "", largura: bitolaOk ? largura : "" });
      aoFechar();
    });
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => (v ? null : aoFechar())}>
      <DialogContent titulo={`Medidas — ${produto.descricao}`} largura="xl">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Digite quantas peças de cada comprimento, como no romaneio. O portal soma as peças, os metros lineares e os m³.
          </p>
          <div className="grid max-w-md grid-cols-2 gap-3">
            <Campo
              rotulo="Espessura (cm)"
              htmlFor="gm-esp"
              ajuda={produto.bitolaDoNome && espessura ? "Lida do nome do produto." : undefined}
            >
              <Input id="gm-esp" inputMode="decimal" value={espessura} onChange={(e) => setEspessura(e.target.value.replace(/[^\d.,]/g, ""))} />
            </Campo>
            <Campo rotulo="Largura (cm)" htmlFor="gm-lar">
              <Input id="gm-lar" inputMode="decimal" value={largura} onChange={(e) => setLargura(e.target.value.replace(/[^\d.,]/g, ""))} />
            </Campo>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6" role="group" aria-label="Peças por comprimento">
            {comprimentos.map((c) => (
              <div key={c} className="rounded-md border border-border p-2">
                <div className="mb-1 flex items-center justify-between gap-1">
                  <label htmlFor={`gm-c-${c}`} className="text-xs font-medium text-muted-foreground">
                    {rotuloComp(c)}
                  </label>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-perigo"
                    aria-label={`Tirar o comprimento ${rotuloComp(c)}`}
                    onClick={() => tirar(c)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                <Input
                  id={`gm-c-${c}`}
                  inputMode="numeric"
                  placeholder="0"
                  className="h-9 text-right"
                  value={pecas[String(c)] ?? ""}
                  onChange={(e) => setPecas((p) => ({ ...p, [String(c)]: e.target.value.replace(/\D/g, "") }))}
                />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Campo rotulo="Outro comprimento (m)" htmlFor="gm-novo">
              <Input
                id="gm-novo"
                inputMode="decimal"
                placeholder="Ex.: 10,5"
                className="w-36"
                value={novo}
                onChange={(e) => setNovo(e.target.value.replace(/[^\d.,]/g, ""))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    adicionar();
                  }
                }}
              />
            </Campo>
            <Button type="button" variante="contorno" onClick={adicionar}>
              <Plus /> Adicionar comprimento
            </Button>
          </div>

          <div className="rounded-md bg-muted p-3 text-sm" aria-live="polite">
            <p className="font-medium" data-testid="totais-medidas">
              {resumoMedidas(totais)}
            </p>
            <p className="text-muted-foreground">
              Vai para o pedido:{" "}
              <strong className="text-foreground">
                {quantidade
                  ? `${quantidade.toNumber().toLocaleString("pt-BR", { maximumFractionDigits: 4 })} ${unidadeTexto(produto.unidade)}`
                  : "—"}
              </strong>{" "}
              (o produto é vendido em {produto.unidade}; o preço do item é por {unidadeTexto(produto.unidade)}).
            </p>
          </div>
          {faltaBitola ? <Alerta tom="alerta">Para calcular os m³, informe a espessura e a largura.</Alerta> : null}
          {pecaInvalida ? <Alerta tom="perigo">Use só números inteiros de peças.</Alerta> : null}
          {podeGuardarGrade && gradeMudou ? (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={guardar} onChange={(e) => setGuardar(e.target.checked)} />
              <span>Guardar estes comprimentos na grade do produto (para os próximos pedidos)</span>
            </label>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2">
            {inicial ? (
              <Button
                type="button"
                variante="fantasma"
                onClick={() => {
                  aoConfirmar(null);
                  aoFechar();
                }}
              >
                Tirar as medidas
              </Button>
            ) : null}
            <Button type="button" variante="contorno" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button type="button" onClick={confirmar} disabled={salvando || !medidas.length || faltaBitola || pecaInvalida}>
              {salvando ? <Loader2 className="animate-spin" /> : null} Usar estas medidas
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Ficha do produto → Grade de comprimentos (como as "variações da grade"):
 * os comprimentos em que a peça vem, para lançar o pedido de compra por medidas.
 */
export function GradeComprimentosProduto({ empresaId, produtoId, inicial }: { empresaId: string; produtoId: string; inicial: number[] | null }) {
  const [lista, setLista] = React.useState<string[]>(() => (inicial?.length ? inicial : []).map((c) => String(c).replace(".", ",")));
  const [salvando, iniciar] = React.useTransition();

  function salvar() {
    const nums = lista.map((v) => lerNum(v)).filter((n) => !Number.isNaN(n) && v_ok(n));
    if (nums.length !== lista.filter((v) => v.trim()).length) {
      toast.error("Cada comprimento precisa ser um número de 0,10 a 30 metros.");
      return;
    }
    iniciar(async () => {
      const r = await salvarComprimentosProduto(empresaId, produtoId, nums);
      if (r.ok && r.dados) {
        setLista(r.dados.comprimentos.map((c) => String(c).replace(".", ",")));
        toast.success(r.mensagem ?? "Grade salva.");
      } else toast.error(r.mensagem ?? "Não foi possível salvar.");
    });
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Os comprimentos (em metros) em que esta peça vem. No pedido de compra, “Lançar por medidas” abre esta grade para digitar as peças de cada
        comprimento. Sem grade, o pedido sugere de 1,00 a 8,50 m.
      </p>
      {lista.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="group" aria-label="Comprimentos da grade">
          {lista.map((v, i) => (
            <Campo key={i} rotulo={`Comprimento ${i + 1} (m)`} htmlFor={`gp-${i}`}>
              <div className="flex gap-1">
                <Input
                  id={`gp-${i}`}
                  inputMode="decimal"
                  value={v}
                  onChange={(e) => setLista((l) => l.map((x, j) => (j === i ? e.target.value.replace(/[^\d.,]/g, "") : x)))}
                />
                <Button
                  type="button"
                  variante="contorno"
                  tamanho="sm"
                  className="h-10"
                  aria-label={`Tirar o comprimento ${i + 1}`}
                  onClick={() => setLista((l) => l.filter((_, j) => j !== i))}
                >
                  <Trash2 className="text-perigo" />
                </Button>
              </div>
            </Campo>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variante="contorno" onClick={() => setLista((l) => [...l, ""])} disabled={lista.length >= 40}>
          <Plus /> Adicionar comprimento
        </Button>
        {!lista.length ? (
          <Button type="button" variante="contorno" onClick={() => setLista(COMPRIMENTOS_PADRAO.map((c) => String(c).replace(".", ",")))}>
            Usar a sugestão (1,00 a 8,50 m)
          </Button>
        ) : null}
        <Button type="button" onClick={salvar} disabled={salvando}>
          {salvando ? <Loader2 className="animate-spin" /> : null} Salvar grade
        </Button>
      </div>
    </div>
  );
}

function v_ok(n: number) {
  return n >= 0.1 && n <= 30;
}
