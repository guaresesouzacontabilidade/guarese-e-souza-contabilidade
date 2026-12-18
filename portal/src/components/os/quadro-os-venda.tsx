"use client";

import * as React from "react";
import { Plus, Trash2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/form";
import { formatarMoeda } from "@/lib/dinheiro";
import { cn } from "@/lib/utils";
import { rotuloMeta, totalServicos, type OsVendaConfig, type ServicoEscolhido } from "@/lib/os/venda-regras";

/** Estado do quadro da OS na venda (o endereço fica com quem usa o quadro). */
export interface EstadoOsVenda {
  gerar: boolean;
  entrega_forma_id: string;
  observacoes: string;
  itens: ServicoEscolhido[];
}

let seq = 0;
const novaChave = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`;

export function estadoInicialOsVenda(config: OsVendaConfig | null): EstadoOsVenda {
  return { gerar: Boolean(config?.obrigatoria), entrega_forma_id: "", observacoes: "", itens: [] };
}

/**
 * Quadro "Ordem de serviço" da venda: como a mercadoria sai (forma de
 * entrega), o endereço quando a forma pede, os serviços cobrados na OS
 * (marcenaria, auxiliar) e o recado para a equipe.
 */
export function QuadroOsVenda({
  config,
  valor,
  aoMudar,
  endereco,
  aoMudarEndereco,
  prefixo = "os-venda",
  className,
}: {
  config: OsVendaConfig;
  valor: EstadoOsVenda;
  aoMudar: (v: EstadoOsVenda) => void;
  endereco: string;
  aoMudarEndereco: (v: string) => void;
  prefixo?: string;
  className?: string;
}) {
  const formas = config.formas.filter((f) => f.ativa || f.id === valor.entrega_forma_id);
  const forma = formas.find((f) => f.id === valor.entrega_forma_id);
  const total = totalServicos(valor.itens);
  const mudar = (p: Partial<EstadoOsVenda>) => aoMudar({ ...valor, ...p });
  const mudarItem = (chave: string, p: Partial<ServicoEscolhido>) => mudar({ itens: valor.itens.map((i) => (i.chave === chave ? { ...i, ...p } : i)) });

  return (
    <section className={cn("space-y-3", className)} data-testid="quadro-os-venda" aria-label="Ordem de serviço da venda">
      {config.obrigatoria ? null : (
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={valor.gerar} onChange={(e) => mudar({ gerar: e.target.checked })} className="mt-0.5" />
          <span>
            <span className="font-medium">Gerar OS junto com a venda</span>
            <span className="block text-xs text-muted-foreground">Para entrega, marcenaria ou auxiliar: a equipe acompanha na esteira das OS.</span>
          </span>
        </label>
      )}
      {valor.gerar ? (
        <>
          <div className="space-y-1.5">
            <p className="text-sm font-medium" id={`${prefixo}-forma`}>
              Como a mercadoria sai? <span className="text-perigo" aria-hidden="true">*</span>
            </p>
            {formas.length ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-labelledby={`${prefixo}-forma`}>
                {formas.map((f) => {
                  const ativa = f.id === valor.entrega_forma_id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      role="radio"
                      aria-checked={ativa}
                      onClick={() => mudar({ entrega_forma_id: f.id })}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                        ativa ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border hover:bg-secondary",
                      )}
                    >
                      <span className="block">{f.nome}</span>
                      <span className="block text-xs font-normal text-muted-foreground">Meta: {rotuloMeta(f.meta_minutos)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Nenhuma forma de entrega ativa. Peça a quem gerencia as OS para cadastrar.</p>
            )}
          </div>
          {forma?.pede_endereco ? (
            <div className="space-y-1.5">
              <label htmlFor={`${prefixo}-endereco`} className="text-sm font-medium">
                Endereço de entrega <span className="text-perigo" aria-hidden="true">*</span>
              </label>
              <Input
                id={`${prefixo}-endereco`}
                value={endereco}
                onChange={(e) => aoMudarEndereco(e.target.value)}
                placeholder="Rua, número, bairro e ponto de referência"
                maxLength={300}
              />
            </div>
          ) : null}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">Serviços da OS</p>
              <Button
                type="button"
                variante="contorno"
                tamanho="sm"
                onClick={() => mudar({ itens: [...valor.itens, { chave: novaChave(), servico_id: null, descricao: "", quantidade: "1", valor: "" }] })}
              >
                <Plus /> Serviço
              </Button>
            </div>
            {valor.itens.length ? (
              <ul className="space-y-2">
                {valor.itens.map((i, n) => (
                  <li key={i.chave} className="grid grid-cols-[minmax(0,1fr)_64px_92px_auto] items-center gap-2">
                    <div className="min-w-0 space-y-1">
                      <Select
                        aria-label={`Serviço ${n + 1}`}
                        value={i.servico_id ?? ""}
                        onChange={(e) => {
                          const s = config.servicos.find((x) => x.id === e.target.value);
                          mudarItem(i.chave, s ? { servico_id: s.id, descricao: s.nome, valor: Number(s.valor_unitario) ? String(s.valor_unitario).replace(".", ",") : "" } : { servico_id: null, descricao: "" });
                        }}
                      >
                        <option value="">Outro serviço (descrever)</option>
                        {config.servicos.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nome}
                          </option>
                        ))}
                      </Select>
                      {i.servico_id ? null : (
                        <Input aria-label={`Descrição do serviço ${n + 1}`} value={i.descricao} onChange={(e) => mudarItem(i.chave, { descricao: e.target.value })} placeholder="Ex.: montagem, auxiliar" maxLength={200} />
                      )}
                    </div>
                    <Input aria-label={`Quantidade do serviço ${n + 1}`} inputMode="decimal" value={i.quantidade} onChange={(e) => mudarItem(i.chave, { quantidade: e.target.value })} />
                    <Input aria-label={`Valor do serviço ${n + 1}`} inputMode="decimal" placeholder="R$" value={i.valor} onChange={(e) => mudarItem(i.chave, { valor: e.target.value })} />
                    <Button type="button" variante="fantasma" tamanho="icone" aria-label={`Tirar o serviço ${n + 1}`} onClick={() => mudar({ itens: valor.itens.filter((x) => x.chave !== i.chave) })}>
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">Sem serviço: a OS acompanha só a separação e a entrega.</p>
            )}
            {total.gt(0) ? (
              <p className="text-sm">
                Serviços: <span className="font-semibold">{formatarMoeda(total)}</span>{" "}
                <span className="text-muted-foreground">(cobrados na OS, à parte da venda)</span>
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${prefixo}-obs`} className="text-sm font-medium">
              Recado para a equipe
            </label>
            <Input
              id={`${prefixo}-obs`}
              value={valor.observacoes}
              onChange={(e) => mudar({ observacoes: e.target.value })}
              placeholder="Medidas, cortes, horário combinado com o cliente..."
              maxLength={2000}
            />
          </div>
        </>
      ) : null}
    </section>
  );
}

/** Ícone do quadro (usado no título dos cartões). */
export const IconeOsVenda = Truck;
