"use client";

import * as React from "react";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * Compartilhar a guia: no celular abre o compartilhamento do aparelho com o
 * link do portal (quem recebe precisa ter acesso à empresa); sem esse recurso,
 * copia o link.
 */
export function BotaoCompartilhar({ titulo, caminho }: { titulo: string; caminho: string }) {
  async function compartilhar() {
    const url = new URL(caminho, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: titulo, text: `${titulo} (abre no portal, com login)`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success("Link da guia copiado. Quem abrir precisa entrar no portal.");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast.error("Não foi possível compartilhar agora.");
    }
  }
  return (
    <Button variante="fantasma" tamanho="sm" onClick={compartilhar} aria-label={`Compartilhar ${titulo}`}>
      <Share2 /> <span className="hidden sm:inline">Compartilhar</span>
    </Button>
  );
}
