"use client";

import * as React from "react";
import { toast } from "sonner";
import { CheckCheck, Loader2, Truck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Alerta } from "@/components/ui/feedback";
import { Campo, Input, Select } from "@/components/ui/form";
import { formatarMoeda } from "@/lib/dinheiro";
import { entregarOs } from "@/lib/os/acoes";
import { QuadroAssinatura } from "./assinatura";
import { FormRecebimento, useResumoRecebimento, Valores } from "./receber-os";

/**
 * Entrega da OS: confere o que falta receber (e recebe na hora, se precisar),
 * registra quem retirou, o documento, a assinatura na tela e quem fez a
 * entrega (obrigatório quando a forma de entrega leva ao endereço do cliente).
 */
export function DialogoEntregar({ empresaId, osId, aoFechar, aoEntregar }: { empresaId: string; osId: string; aoFechar: () => void; aoEntregar: () => void }) {
  const { resumo, erro, carregar } = useResumoRecebimento(empresaId, osId);
  const [nome, setNome] = React.useState("");
  const [documento, setDocumento] = React.useState("");
  const [assinatura, setAssinatura] = React.useState<string | null>(null);
  const [assinar, setAssinar] = React.useState(false);
  const [receber, setReceber] = React.useState(false);
  const [pendente, iniciar] = React.useTransition();
  // Entregador: alguém da equipe ou "outro" (nome digitado)
  const [informarEntregador, setInformarEntregador] = React.useState(false);
  const [entregadorId, setEntregadorId] = React.useState("");
  const [entregadorNome, setEntregadorNome] = React.useState("");
  const [entregadorTelefone, setEntregadorTelefone] = React.useState("");
  const [entregadorVeiculo, setEntregadorVeiculo] = React.useState("");

  const exigeAssinatura = Boolean(resumo?.exigirAssinatura);
  const bloqueadoPagamento = Boolean(resumo && resumo.exigirPagamento && resumo.falta > 0);
  const mostrarQuadro = exigeAssinatura || assinar;
  const exigeEntregador = Boolean(resumo?.entrega.levaAoEndereco);
  const mostrarEntregador = exigeEntregador || informarEntregador;
  const entregadorOk = entregadorId === "outro" ? entregadorNome.trim().length >= 2 : Boolean(entregadorId);
  const podeConfirmar =
    resumo && !bloqueadoPagamento && (!exigeAssinatura || (assinatura && nome.trim().length >= 2)) && (!exigeEntregador || entregadorOk);

  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent titulo={resumo ? `Entregar a OS nº ${resumo.numero}` : "Entregar"} descricao={resumo ? `Cliente: ${resumo.cliente}` : undefined} largura="md">
        {erro ? <Alerta tom="perigo">{erro}</Alerta> : null}
        {!resumo && !erro ? <Loader2 className="mx-auto my-6 size-6 animate-spin text-muted-foreground" /> : null}
        {resumo ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!podeConfirmar) return;
              iniciar(async () => {
                const r = await entregarOs(empresaId, osId, {
                  retirado_por: nome,
                  retirado_documento: documento,
                  assinatura: mostrarQuadro ? assinatura : null,
                  ...(mostrarEntregador && entregadorId
                    ? {
                        entregador_id: entregadorId === "outro" ? null : entregadorId,
                        entregador_nome: entregadorId === "outro" ? entregadorNome : "",
                        entregador_telefone: entregadorTelefone,
                        entregador_veiculo: entregadorVeiculo,
                      }
                    : {}),
                });
                if (r.ok) {
                  toast.success(`OS nº ${resumo.numero} entregue.`);
                  aoEntregar();
                } else toast.error(r.mensagem ?? "Não foi possível entregar.");
              });
            }}
          >
            {resumo.total > 0 ? <Valores r={resumo} /> : null}
            {resumo.falta > 0 ? (
              <div className="space-y-2">
                <Alerta tom={bloqueadoPagamento ? "alerta" : "info"}>
                  Falta receber {formatarMoeda(resumo.falta)}.{bloqueadoPagamento ? " A loja pede o pagamento antes da entrega." : " Dá para entregar e receber depois."}
                </Alerta>
                {resumo.podeReceber && !receber ? (
                  <Button type="button" variante="contorno" tamanho="sm" onClick={() => setReceber(true)}>
                    <Wallet /> Receber agora
                  </Button>
                ) : null}
                {receber ? (
                  <div className="rounded-lg border border-border p-3">
                    <FormRecebimento
                      key={`${resumo.recebido}-${resumo.aReceber}`}
                      empresaId={empresaId}
                      osId={osId}
                      r={resumo}
                      aoRegistrar={() => {
                        setReceber(false);
                        carregar();
                      }}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
            {mostrarEntregador ? (
              <section className="space-y-3 rounded-lg border border-border p-3" aria-label="Entregador">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <Truck className="size-4 text-primary" /> Entregador{resumo.entrega.forma ? ` · ${resumo.entrega.forma}` : ""}
                </p>
                <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                  <Campo rotulo="Quem entregou?" htmlFor="os-entregador" obrigatorio={exigeEntregador}>
                    <Select id="os-entregador" value={entregadorId} onChange={(e) => setEntregadorId(e.target.value)}>
                      <option value="">Escolha</option>
                      {resumo.equipe.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome}
                        </option>
                      ))}
                      <option value="outro">Outra pessoa (digitar o nome)</option>
                    </Select>
                  </Campo>
                  {entregadorId === "outro" ? (
                    <Campo rotulo="Nome do entregador" htmlFor="os-entregador-nome" obrigatorio={exigeEntregador}>
                      <Input id="os-entregador-nome" value={entregadorNome} onChange={(e) => setEntregadorNome(e.target.value)} maxLength={120} autoComplete="off" />
                    </Campo>
                  ) : null}
                  <Campo rotulo="Telefone do entregador" htmlFor="os-entregador-tel" ajuda="Opcional.">
                    <Input id="os-entregador-tel" inputMode="tel" value={entregadorTelefone} onChange={(e) => setEntregadorTelefone(e.target.value)} maxLength={20} autoComplete="off" />
                  </Campo>
                  <Campo rotulo="Veículo ou placa" htmlFor="os-entregador-veiculo" ajuda="Opcional (ex.: Moto ABC1D23).">
                    <Input id="os-entregador-veiculo" value={entregadorVeiculo} onChange={(e) => setEntregadorVeiculo(e.target.value)} maxLength={60} autoComplete="off" />
                  </Campo>
                </div>
              </section>
            ) : (
              <Button type="button" variante="link" tamanho="sm" onClick={() => setInformarEntregador(true)}>
                <Truck /> Informar quem fez a entrega (opcional)
              </Button>
            )}
            <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <Campo rotulo={exigeEntregador ? "Quem recebeu?" : "Quem retirou?"} htmlFor="os-retirado" obrigatorio={exigeAssinatura} ajuda={exigeAssinatura ? undefined : "Opcional."}>
                <Input id="os-retirado" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} autoComplete="off" />
              </Campo>
              <Campo rotulo="Documento (CPF ou RG)" htmlFor="os-retirado-doc" ajuda="Opcional.">
                <Input id="os-retirado-doc" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={30} autoComplete="off" />
              </Campo>
            </div>
            {mostrarQuadro ? (
              <div>
                <p className="mb-1 text-sm font-medium">Assinatura de quem retira{exigeAssinatura ? " (obrigatória)" : ""}</p>
                <QuadroAssinatura aoMudar={setAssinatura} desabilitado={pendente} />
              </div>
            ) : (
              <Button type="button" variante="link" tamanho="sm" onClick={() => setAssinar(true)}>
                Pegar a assinatura na tela (opcional)
              </Button>
            )}
            <div className="flex justify-end">
              <Button type="submit" disabled={!podeConfirmar || pendente}>
                {pendente ? <Loader2 className="animate-spin" /> : <CheckCheck />} Confirmar entrega
              </Button>
            </div>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
