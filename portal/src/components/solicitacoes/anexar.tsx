"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SeletorAnexos, type Anexo } from "@/components/mensagens/anexos";
import { enviarMensagem } from "@/lib/mensagens/acoes";

/**
 * Anexar o documento que falta direto na solicitação: o arquivo vai para a
 * conversa ligada a ela (o escritório recebe o aviso e o histórico guarda).
 * Enviar não conclui a conferência — o escritório confere depois.
 */
export function AnexarNaSolicitacao({
  empresaId,
  conversaId,
  numero,
  anexos: cfg,
}: {
  empresaId: string;
  conversaId: string;
  numero: number;
  anexos: { categoria: string; competencia: string; extensoes: string[]; limiteMb: number };
}) {
  const router = useRouter();
  const [anexos, setAnexos] = React.useState<Anexo[]>([]);
  const [pendente, iniciar] = React.useTransition();
  function enviar() {
    iniciar(async () => {
      const r = await enviarMensagem(empresaId, conversaId, `Documento enviado para a solicitação nº ${numero}.`, false, anexos.map((a) => a.id));
      if (!r.ok) {
        toast.error(r.mensagem ?? "Não foi possível enviar.");
        return;
      }
      toast.success("Documento enviado. O escritório confere e avisa.");
      setAnexos([]);
      router.refresh();
    });
  }
  return (
    <div className="space-y-3">
      <SeletorAnexos empresaId={empresaId} anexos={anexos} aoMudar={setAnexos} {...cfg} />
      <Button onClick={enviar} disabled={!anexos.length || pendente}>
        <Paperclip /> {pendente ? "Enviando..." : "Enviar para a solicitação"}
      </Button>
    </div>
  );
}
