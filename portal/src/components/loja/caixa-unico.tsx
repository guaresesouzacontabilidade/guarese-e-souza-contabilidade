"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/form";
import { definirCaixaUnico } from "@/lib/gestao/acoes";

/** Opção "Caixa único da loja" (quem gerencia): a equipe vende no caixa que já está aberto. */
export function OpcaoCaixaUnico({ empresaId, ativo }: { empresaId: string; ativo: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = React.useTransition();
  function alternar(v: boolean) {
    iniciar(async () => {
      const r = await definirCaixaUnico(empresaId, v);
      if (r.ok) {
        toast.success(r.mensagem ?? "Salvo.");
        router.refresh();
      } else toast.error(r.mensagem ?? "Não foi possível salvar.");
    });
  }
  return (
    <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm">
      <Checkbox checked={ativo} disabled={pendente} onChange={(e) => alternar(e.target.checked)} aria-label="Caixa único da loja" className="mt-0.5" />
      <span>
        <span className="block font-medium">Caixa único da loja</span>
        <span className="text-muted-foreground">
          Toda a equipe (ex.: o balcão) vende e recebe no caixa que já está aberto, sem abrir o próprio. No fechamento sai tudo junto, com quem fez cada
          venda. Sangria e fechamento continuam com quem abriu o caixa ou com quem gerencia a loja.
        </span>
      </span>
    </label>
  );
}
