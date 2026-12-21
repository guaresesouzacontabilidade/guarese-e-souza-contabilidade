"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, MessageCircle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { registrarWhatsappCobranca } from "@/lib/honorarios/acoes-whatsapp";

/**
 * Abre o WhatsApp do escritório (aplicativo ou WhatsApp Web) na conversa do
 * cliente com a mensagem pronta e anota o envio. Quem clica aperta "Enviar"
 * no WhatsApp.
 */
export function BotaoWhatsappCobranca({
  href,
  cobrancaId,
  etapa,
  dias,
  children,
  variante = "primario",
  tamanho = "sm",
}: {
  href: string;
  cobrancaId: string;
  etapa: "emissao" | "lembrete" | "avulso";
  dias: number | null;
  children?: React.ReactNode;
  variante?: ButtonProps["variante"];
  tamanho?: ButtonProps["tamanho"];
}) {
  const router = useRouter();
  const [pendente, iniciar] = React.useTransition();
  const [feito, setFeito] = React.useState(false);
  return (
    <Button asChild variante={feito ? "contorno" : variante} tamanho={tamanho}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={pendente || undefined}
        onClick={() => {
          iniciar(async () => {
            const r = await registrarWhatsappCobranca(cobrancaId, etapa, dias);
            if (!r.ok) {
              toast.error(r.mensagem ?? "Não foi possível anotar o envio.");
              return;
            }
            setFeito(true);
            toast.success(r.mensagem ?? "Envio anotado.");
            router.refresh();
          });
        }}
      >
        {pendente ? <Loader2 className="animate-spin" /> : feito ? <Check /> : <MessageCircle />} {children ?? "WhatsApp"}
      </a>
    </Button>
  );
}
