"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Campo, Checkbox, Input } from "@/components/ui/form";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { definirOsObrigatoria, salvarFormaEntrega } from "@/lib/os/acoes-venda";
import { rotuloMeta, type FormaEntrega } from "@/lib/os/venda-regras";

/** Cadastro das formas de entrega da OS da venda (moto, caminhão, balcão...). */
export function FormasEntregaOs({ empresaId, formas }: { empresaId: string; formas: FormaEntrega[] }) {
  const [editando, setEditando] = React.useState<FormaEntrega | "nova" | null>(null);
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-border rounded-lg border border-border" data-testid="formas-entrega">
        {formas.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
            <div>
              <p className="font-medium">
                {f.nome} {f.ativa ? null : <Badge>desativada</Badge>}
              </p>
              <p className="text-xs text-muted-foreground">
                Meta: {rotuloMeta(f.meta_minutos)} · {f.pede_endereco ? "pede o endereço de entrega" : "sem endereço"}
              </p>
            </div>
            <Button variante="fantasma" tamanho="sm" onClick={() => setEditando(f)} aria-label={`Editar ${f.nome}`}>
              <Pencil /> Editar
            </Button>
          </li>
        ))}
      </ul>
      <Button variante="contorno" onClick={() => setEditando("nova")}>
        <Plus /> Nova forma de entrega
      </Button>
      {editando ? <EditarForma empresaId={empresaId} forma={editando === "nova" ? null : editando} aoFechar={() => setEditando(null)} /> : null}
    </div>
  );
}

function EditarForma({ empresaId, forma, aoFechar }: { empresaId: string; forma: FormaEntrega | null; aoFechar: () => void }) {
  const router = useRouter();
  const [nome, setNome] = React.useState(forma?.nome ?? "");
  const [meta, setMeta] = React.useState(forma?.meta_minutos ? String(forma.meta_minutos) : "");
  const [pedeEndereco, setPedeEndereco] = React.useState(forma?.pede_endereco ?? true);
  const [ativa, setAtiva] = React.useState(forma?.ativa ?? true);
  const [enviando, setEnviando] = React.useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    const r = await salvarFormaEntrega(empresaId, forma?.id ?? null, { nome, meta_minutos: meta, pede_endereco: pedeEndereco, ativa });
    setEnviando(false);
    if (!r.ok) return toast.error(r.mensagem ?? "Não foi possível salvar.");
    toast.success(r.mensagem);
    aoFechar();
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent titulo={forma ? `Editar ${forma.nome}` : "Nova forma de entrega"} descricao="Aparece no quadro da OS quando o caixa finaliza a venda.">
        <form onSubmit={salvar} className="space-y-4">
          <Campo rotulo="Nome" htmlFor="forma-nome" obrigatorio>
            <Input id="forma-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} placeholder="Ex.: Moto, Caminhão, Retirada no balcão" autoFocus />
          </Campo>
          <Campo rotulo="Meta de tempo (minutos)" htmlFor="forma-meta" ajuda="Da venda finalizada até a OS entregue. Ex.: 30 (balcão), 120 (moto), 1440 (1 dia). Em branco: sem meta.">
            <Input id="forma-meta" inputMode="numeric" value={meta} onChange={(e) => setMeta(e.target.value.replace(/\D/g, "").slice(0, 5))} />
          </Campo>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={pedeEndereco} onChange={(e) => setPedeEndereco(e.target.checked)} /> Pede o endereço de entrega
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={ativa} onChange={(e) => setAtiva(e.target.checked)} /> Ativa (aparece no caixa)
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variante="contorno" onClick={aoFechar}>
              Voltar
            </Button>
            <Button type="submit" disabled={enviando}>
              {enviando ? <Loader2 className="animate-spin" /> : null} Salvar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Opção da Loja: "Toda venda gera OS" (o caixa só finaliza com o quadro da OS). */
export function OpcaoOsObrigatoria({ empresaId, ligada }: { empresaId: string; ligada: boolean }) {
  const router = useRouter();
  const [valor, setValor] = React.useState(ligada);
  const [enviando, setEnviando] = React.useState(false);
  async function mudar(novo: boolean) {
    setEnviando(true);
    const r = await definirOsObrigatoria(empresaId, novo);
    setEnviando(false);
    if (!r.ok) return toast.error(r.mensagem ?? "Não foi possível mudar a opção.");
    setValor(novo);
    toast.success(r.mensagem);
    router.refresh();
  }
  return (
    <label className="flex items-start gap-3 text-sm">
      <Checkbox checked={valor} disabled={enviando} onChange={(e) => void mudar(e.target.checked)} className="mt-0.5" data-testid="os-obrigatoria" />
      <span>
        <span className="font-medium">Toda venda gera OS</span>
        <span className="block text-muted-foreground">
          O caixa só finaliza a venda com o quadro da ordem de serviço preenchido: como a mercadoria sai (balcão, moto, caminhão...) e, se tiver, os
          serviços. As formas de entrega ficam em Ordens de serviço → Serviços e equipe.
        </span>
      </span>
    </label>
  );
}
