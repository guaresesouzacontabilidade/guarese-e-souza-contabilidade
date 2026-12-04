"use client";

import * as React from "react";
import Link from "next/link";
import { CreditCard, Pencil, Plus, Power, QrCode, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Campo, Input, Select } from "@/components/ui/form";
import { Alerta } from "@/components/ui/feedback";
import { BotaoAcao, BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { salvarFormaPagamento, situacaoFormaPagamento } from "@/lib/gestao/acoes";
import { resumoTaxas, TIPOS_FORMA_PAGAMENTO, type TaxaFormaPagamento, type TipoFormaPagamento } from "@/lib/gestao/formas-pagamento";

export interface FormaPagamentoCadastro {
  id: string;
  nome: string;
  tipo: TipoFormaPagamento;
  conta_financeira_id: string;
  maquininha_contrato_id: string | null;
  ordem: number;
  ativa: boolean;
}

export interface MaquininhaForma {
  id: string;
  nome: string;
  taxas: TaxaFormaPagamento[];
}

const ICONE: Record<TipoFormaPagamento, React.ComponentType<{ className?: string }>> = {
  pix: QrCode,
  cartao_debito: CreditCard,
  cartao_credito: CreditCard,
  outro: Receipt,
};

/**
 * Loja → Configurações → Formas de pagamento: cada forma (Pix Sicredi, Crédito
 * InfinitePay...) diz em que conta o dinheiro entra e qual maquininha cobra
 * taxa. A taxa vira despesa na hora da venda e a conta fica com o líquido.
 */
export function FormasPagamentoLoja({
  empresaId,
  formas,
  contas,
  maquininhas,
  contaDinheiroId,
}: {
  empresaId: string;
  formas: FormaPagamentoCadastro[];
  contas: { id: string; nome: string; tipo: string }[];
  maquininhas: MaquininhaForma[];
  contaDinheiroId: string | null;
}) {
  const [editando, setEditando] = React.useState<FormaPagamentoCadastro | "nova" | null>(null);
  const contaPorId = new Map(contas.map((c) => [c.id, c.nome]));
  const maqPorId = new Map(maquininhas.map((m) => [m.id, m]));
  const ativas = formas.filter((f) => f.ativa);
  const inativas = formas.filter((f) => !f.ativa);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-semibold">Formas de pagamento</h2>
          <p className="text-sm text-muted-foreground">
            Aparecem no caixa e no recebimento das ordens de serviço. Cada uma entra na conta escolhida; com maquininha, a taxa é descontada na hora:
            a venda continua pelo valor cheio e a taxa vira despesa “Taxas de cartão”. O dinheiro vai sempre para a conta do caixa.
          </p>
        </div>
        <Button onClick={() => setEditando("nova")}>
          <Plus /> Nova forma de pagamento
        </Button>
      </div>

      {ativas.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Formas de pagamento ativas">
          {ativas.map((f) => {
            const Icone = ICONE[f.tipo];
            const maq = f.maquininha_contrato_id ? maqPorId.get(f.maquininha_contrato_id) : null;
            return (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 space-y-0.5">
                  <p className="flex items-center gap-2 font-medium">
                    <Icone className="size-4 text-muted-foreground" /> {f.nome} <Badge variante="neutro">{TIPOS_FORMA_PAGAMENTO[f.tipo].split(" (")[0]}</Badge>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Entra em: {contaPorId.get(f.conta_financeira_id) ?? "conta desativada"}
                    {maq ? ` · Maquininha: ${maq.nome} (${resumoTaxas(maq.taxas)})` : f.tipo !== "outro" ? " · sem taxa" : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button tamanho="sm" variante="contorno" onClick={() => setEditando(f)} aria-label={`Editar ${f.nome}`}>
                    <Pencil /> Editar
                  </Button>
                  <BotaoAcao
                    tamanho="sm"
                    variante="contorno"
                    acao={() => situacaoFormaPagamento(empresaId, f.id, false)}
                    confirmar={{ titulo: `Desativar “${f.nome}”?`, descricao: "Some do caixa. As vendas já feitas continuam com ela no histórico.", textoConfirmar: "Desativar" }}
                  >
                    <Power /> Desativar
                  </BotaoAcao>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Alerta tom="info">Nenhuma forma de pagamento ativa: o caixa mostra Pix, débito e crédito nas contas acima.</Alerta>
      )}

      {inativas.length ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Desativadas ({inativas.length})</summary>
          <ul className="mt-2 space-y-1">
            {inativas.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2">
                <span>{f.nome}</span>
                <BotaoAcao tamanho="sm" variante="fantasma" acao={() => situacaoFormaPagamento(empresaId, f.id, true)}>
                  Reativar
                </BotaoAcao>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <Dialog open={editando !== null} onOpenChange={(v) => (v ? null : setEditando(null))}>
        {editando ? (
          <DialogContent titulo={editando === "nova" ? "Nova forma de pagamento" : `Editar “${editando.nome}”`} largura="lg">
            <FormForma
              empresaId={empresaId}
              forma={editando === "nova" ? null : editando}
              contas={contas.filter((c) => c.id !== contaDinheiroId)}
              maquininhas={maquininhas}
              aoSalvar={() => setEditando(null)}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function FormForma({
  empresaId,
  forma,
  contas,
  maquininhas,
  aoSalvar,
}: {
  empresaId: string;
  forma: FormaPagamentoCadastro | null;
  contas: { id: string; nome: string; tipo: string }[];
  maquininhas: MaquininhaForma[];
  aoSalvar: () => void;
}) {
  const [tipo, setTipo] = React.useState<TipoFormaPagamento>(forma?.tipo ?? "pix");
  const [maquininha, setMaquininha] = React.useState(forma?.maquininha_contrato_id ?? "");
  const escolhida = maquininhas.find((m) => m.id === maquininha);
  return (
    <FormularioAcao acao={salvarFormaPagamento.bind(null, empresaId)} aoSucesso={aoSalvar} manterAoErrar className="space-y-4">
      {({ estado, pendente }) => {
        const e = estado.erros ?? {};
        return (
          <>
            {estado.mensagem && !estado.ok ? <Alerta tom="perigo">{estado.mensagem}</Alerta> : null}
            <input type="hidden" name="id" value={forma?.id ?? ""} />
            <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              <Campo rotulo="Nome no caixa" htmlFor="fp-nome" obrigatorio erro={e.nome} ajuda="Ex.: Pix Sicredi, Pix InfinitePay, Crédito InfinitePay.">
                <Input id="fp-nome" name="nome" maxLength={40} defaultValue={forma?.nome ?? ""} required />
              </Campo>
              <Campo rotulo="Tipo" htmlFor="fp-tipo" obrigatorio erro={e.tipo}>
                <Select id="fp-tipo" name="tipo" value={tipo} onChange={(ev) => setTipo(ev.target.value as TipoFormaPagamento)}>
                  {Object.entries(TIPOS_FORMA_PAGAMENTO).map(([v, r]) => (
                    <option key={v} value={v}>
                      {r}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo rotulo="Conta que recebe" htmlFor="fp-conta" obrigatorio erro={e.conta_financeira_id} ajuda="A conta do banco ou da maquininha no Financeiro.">
                <Select id="fp-conta" name="conta_financeira_id" defaultValue={forma?.conta_financeira_id ?? ""} required>
                  <option value="">Escolha</option>
                  {contas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo rotulo="Ordem no caixa" htmlFor="fp-ordem" ajuda="Menor aparece primeiro.">
                <Input id="fp-ordem" name="ordem" type="number" min={0} max={999} defaultValue={forma?.ordem ?? 100} />
              </Campo>
              {tipo !== "outro" ? (
                <Campo
                  rotulo="Maquininha (taxas)"
                  htmlFor="fp-maquininha"
                  erro={e.maquininha_contrato_id}
                  className="sm:col-span-2"
                  ajuda={escolhida ? `Taxas: ${resumoTaxas(escolhida.taxas)}` : "Sem maquininha, não desconta taxa."}
                >
                  <Select id="fp-maquininha" name="maquininha_contrato_id" value={maquininha} onChange={(ev) => setMaquininha(ev.target.value)}>
                    <option value="">Sem taxa</option>
                    {maquininhas.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome}
                      </option>
                    ))}
                  </Select>
                </Campo>
              ) : null}
            </div>
            {tipo !== "outro" ? (
              <p className="text-xs text-muted-foreground">
                As taxas de cada maquininha (débito, crédito à vista, parcelado por número de parcelas e Pix) ficam em{" "}
                <Link href={`/e/${empresaId}/maquininhas`} className="underline">
                  Maquininhas → Contratos e taxas
                </Link>
                . As mesmas taxas servem para conferir se a maquininha cobrou o combinado.
              </p>
            ) : null}
            <div className="flex justify-end">
              <BotaoEnviar pendente={pendente}>Salvar</BotaoEnviar>
            </div>
          </>
        );
      }}
    </FormularioAcao>
  );
}
