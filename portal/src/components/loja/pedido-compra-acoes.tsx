"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, PackageCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Campo, Input, Select, Textarea } from "@/components/ui/form";
import { Alerta } from "@/components/ui/feedback";
import { cancelarPedidoCompra, decidirPedidoCompra, receberNotaPedido } from "@/lib/gestao/acoes-compras";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";

/** Aprovar (vira contas a pagar) ou reprovar com o motivo. */
export function DecidirPedidoCompra({ empresaId, pedidoId, total, parcelas }: { empresaId: string; pedidoId: string; total: number; parcelas: number }) {
  const router = useRouter();
  const [pendente, iniciar] = React.useTransition();
  const [reprovando, setReprovando] = React.useState(false);
  const [motivo, setMotivo] = React.useState("");
  const [confirmando, setConfirmando] = React.useState(false);

  function decidir(aprovar: boolean) {
    iniciar(async () => {
      const r = await decidirPedidoCompra(empresaId, pedidoId, aprovar, motivo);
      if (r.ok) {
        toast.success(r.mensagem ?? "Pronto.");
        setReprovando(false);
        setConfirmando(false);
        router.refresh();
      } else toast.error(r.mensagem ?? "Não foi possível concluir.");
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => setConfirmando(true)} disabled={pendente}>
        <Check /> Aprovar
      </Button>
      <Button variante="contorno" onClick={() => setReprovando(true)} disabled={pendente}>
        <X /> Reprovar
      </Button>
      <Dialog open={confirmando} onOpenChange={setConfirmando}>
        <DialogContent titulo="Aprovar o pedido de compra?">
          <p className="text-sm text-muted-foreground">
            {parcelas > 1 ? `As ${parcelas} parcelas` : "A conta"} de {formatarMoeda(total)} entram no contas a pagar do fornecedor, já aprovadas. Quando a nota
            chegar, as contas passam a ser as da nota.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variante="contorno" onClick={() => setConfirmando(false)}>
              Voltar
            </Button>
            <Button onClick={() => decidir(true)} disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <Check />} Aprovar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={reprovando} onOpenChange={setReprovando}>
        <DialogContent titulo="Reprovar o pedido">
          <Campo rotulo="Motivo" htmlFor="pc-motivo" obrigatorio ajuda="Quem lançou recebe o aviso e pode ajustar o pedido.">
            <Textarea id="pc-motivo" rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </Campo>
          <div className="mt-4 flex justify-end gap-2">
            <Button variante="contorno" onClick={() => setReprovando(false)}>
              Voltar
            </Button>
            <Button variante="perigo" onClick={() => decidir(false)} disabled={pendente || motivo.trim().length < 3}>
              {pendente ? <Loader2 className="animate-spin" /> : <X />} Reprovar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Cancelar o pedido (antes de receber): as contas a pagar dele são canceladas. */
export function CancelarPedidoCompra({ empresaId, pedidoId }: { empresaId: string; pedidoId: string }) {
  const router = useRouter();
  const [aberto, setAberto] = React.useState(false);
  const [motivo, setMotivo] = React.useState("");
  const [pendente, iniciar] = React.useTransition();
  return (
    <>
      <Button variante="fantasma" onClick={() => setAberto(true)}>
        Cancelar pedido
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent titulo="Cancelar o pedido de compra">
          <p className="mb-3 text-sm text-muted-foreground">As contas a pagar deste pedido são canceladas. Se alguma já foi paga, estorne o pagamento no Financeiro antes.</p>
          <Campo rotulo="Motivo" htmlFor="pc-cancelar" obrigatorio>
            <Textarea id="pc-cancelar" rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </Campo>
          <div className="mt-4 flex justify-end gap-2">
            <Button variante="contorno" onClick={() => setAberto(false)}>
              Voltar
            </Button>
            <Button
              variante="perigo"
              disabled={pendente || motivo.trim().length < 3}
              onClick={() =>
                iniciar(async () => {
                  const r = await cancelarPedidoCompra(empresaId, pedidoId, motivo);
                  if (r.ok) {
                    toast.success(r.mensagem ?? "Pedido cancelado.");
                    setAberto(false);
                    router.refresh();
                  } else toast.error(r.mensagem ?? "Não foi possível cancelar.");
                })
              }
            >
              {pendente ? <Loader2 className="animate-spin" /> : null} Cancelar pedido
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export interface NotaParaLigar {
  chave: string;
  documento_fiscal_id: string | null;
  nota_pdf_id: string | null;
  numero: string | null;
  data_emissao: string | null;
  valor_total: number;
  no_estoque: boolean;
  /** Quantidade que entrou no estoque por produto (só nas notas em XML). */
  produtos: Record<string, number>;
}

export interface ItemParaReceber {
  id: string;
  produto_id: string;
  descricao: string;
  unidade: string;
  falta: string;
}

/** Ligar ao pedido a nota de compra que já deu entrada no estoque. */
export function ReceberNotaPedido({
  empresaId,
  pedidoId,
  notas,
  itens,
  entradaHref,
}: {
  empresaId: string;
  pedidoId: string;
  notas: NotaParaLigar[];
  itens: ItemParaReceber[];
  entradaHref: string;
}) {
  const router = useRouter();
  const [aberto, setAberto] = React.useState(false);
  const [nota, setNota] = React.useState("");
  const [qtds, setQtds] = React.useState<Record<string, string>>({});
  const [pendente, iniciar] = React.useTransition();
  const escolhida = notas.find((n) => n.chave === nota);

  function escolher(chave: string) {
    setNota(chave);
    const n = notas.find((x) => x.chave === chave);
    // Sugere o que entrou no estoque por esta nota (XML) ou o que falta receber
    setQtds(
      Object.fromEntries(
        itens.map((i) => {
          const entrou = n?.produtos[i.produto_id];
          const falta = Number(i.falta);
          const q = entrou !== undefined ? Math.min(Number(entrou), falta) : falta;
          return [i.id, q > 0 ? String(q).replace(".", ",") : "0"];
        }),
      ),
    );
  }

  return (
    <>
      <Button onClick={() => setAberto(true)}>
        <PackageCheck /> Receber pela nota
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent titulo="Receber a mercadoria pela nota" largura="lg">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Primeiro dê entrada da nota no estoque (como sempre). Depois escolha a nota aqui: as quantidades recebidas são marcadas e as contas do
              pedido passam a ser as da nota, sem lançar duas vezes.
            </p>
            {notas.length === 0 ? (
              <Alerta tom="info" titulo="Nenhuma nota deste fornecedor para ligar">
                A nota aparece aqui depois de dar entrada no estoque.{" "}
                <a href={entradaHref} className="underline">
                  Ir para Entrada de mercadorias
                </a>
                .
              </Alerta>
            ) : (
              <Campo rotulo="Nota de compra" htmlFor="pc-nota" obrigatorio>
                <Select id="pc-nota" value={nota} onChange={(e) => escolher(e.target.value)}>
                  <option value="">Escolha a nota</option>
                  {notas.map((n) => (
                    <option key={n.chave} value={n.chave} disabled={!n.no_estoque}>
                      Nota {n.numero ?? "s/nº"} — {n.data_emissao ? formatarData(n.data_emissao) : ""} — {formatarMoeda(n.valor_total)}
                      {n.no_estoque ? "" : " (falta dar entrada no estoque)"}
                    </option>
                  ))}
                </Select>
              </Campo>
            )}
            {escolhida ? (
              <ul className="divide-y divide-border rounded-md border border-border" aria-label="O que veio nesta nota">
                {itens.map((i) => (
                  <li key={i.id} className="grid gap-2 p-3 sm:grid-cols-[1fr_9rem] sm:items-end">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{i.descricao}</p>
                      <p className="text-xs text-muted-foreground">
                        Falta receber: {i.falta.replace(".", ",")} {i.unidade}
                      </p>
                    </div>
                    <Campo rotulo="Veio nesta nota" htmlFor={`pc-r-${i.id}`}>
                      <Input
                        id={`pc-r-${i.id}`}
                        inputMode="decimal"
                        value={qtds[i.id] ?? ""}
                        onChange={(e) => setQtds((q) => ({ ...q, [i.id]: e.target.value.replace(/[^\d.,]/g, "") }))}
                      />
                    </Campo>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variante="contorno" onClick={() => setAberto(false)}>
                Voltar
              </Button>
              <Button
                disabled={pendente || !escolhida}
                onClick={() =>
                  iniciar(async () => {
                    if (!escolhida) return;
                    const r = await receberNotaPedido(empresaId, pedidoId, {
                      documento_fiscal_id: escolhida.documento_fiscal_id,
                      nota_pdf_id: escolhida.nota_pdf_id,
                      itens: itens.map((i) => ({ item_id: i.id, quantidade: qtds[i.id] ?? "" })),
                    });
                    if (r.ok) {
                      toast.success(r.mensagem ?? "Nota ligada ao pedido.");
                      if (r.dados?.confirmadas)
                        toast.warning("A conta desta nota já tinha sido confirmada no Financeiro. Confira o contas a pagar para não pagar duas vezes.", {
                          duration: 15000,
                        });
                      setAberto(false);
                      router.refresh();
                    } else toast.error(r.mensagem ?? "Não foi possível ligar a nota.");
                  })
                }
              >
                {pendente ? <Loader2 className="animate-spin" /> : <PackageCheck />} Ligar a nota ao pedido
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
