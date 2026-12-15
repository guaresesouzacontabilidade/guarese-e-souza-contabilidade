"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarClock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Alerta } from "@/components/ui/feedback";
import { Campo, Input, Textarea } from "@/components/ui/form";
import { recombinarPrazoOs } from "@/lib/os/acoes";

/** ISO → "AAAA-MM-DDTHH:MM" no horário de Brasília/Tocantins (UTC−3, sem horário de verão). */
function paraCampo(iso: string | null): string {
  const base = iso ? new Date(iso) : new Date(Date.now() + 24 * 3_600_000);
  return new Date(base.getTime() - 3 * 3_600_000).toISOString().slice(0, 16);
}

/**
 * Novo prazo combinado com o cliente. O prazo dado na abertura não muda na
 * edição: fica guardado como "prazo original" e a OS mostra o novo, quem
 * recombinou, quando e o motivo.
 */
export function NovoPrazoOs({ empresaId, osId, prazoAtual }: { empresaId: string; osId: string; prazoAtual: string | null }) {
  const router = useRouter();
  const [aberto, setAberto] = React.useState(false);
  const [prazo, setPrazo] = React.useState(() => paraCampo(prazoAtual));
  const [motivo, setMotivo] = React.useState("");
  const [erros, setErros] = React.useState<Record<string, string[] | undefined>>({});
  const [erro, setErro] = React.useState<string | null>(null);
  const [pendente, iniciar] = React.useTransition();

  return (
    <>
      <Button type="button" variante="contorno" tamanho="sm" onClick={() => setAberto(true)}>
        <CalendarClock /> Novo prazo combinado
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent
          titulo="Novo prazo combinado"
          descricao="O prazo dado na abertura continua guardado. A OS passa a mostrar o novo prazo, quem combinou e o motivo."
          largura="sm"
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              iniciar(async () => {
                const r = await recombinarPrazoOs(empresaId, osId, { prazo, motivo });
                if (r.ok) {
                  toast.success(r.mensagem ?? "Novo prazo registrado.");
                  setAberto(false);
                  setMotivo("");
                  router.refresh();
                } else {
                  setErro(r.mensagem ?? "Não foi possível registrar.");
                  setErros(r.erros ?? {});
                }
              });
            }}
          >
            {erro ? <Alerta tom="perigo">{erro}</Alerta> : null}
            <Campo rotulo="Novo prazo (data e hora)" htmlFor="os-novo-prazo" obrigatorio erro={erros.prazo}>
              <Input id="os-novo-prazo" type="datetime-local" value={prazo} onChange={(e) => setPrazo(e.target.value)} required />
            </Campo>
            <Campo rotulo="Motivo" htmlFor="os-novo-prazo-motivo" obrigatorio erro={erros.motivo} ajuda="Ex.: cliente pediu para entregar no dia 18; prazo lançado errado na abertura.">
              <Textarea id="os-novo-prazo-motivo" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} required />
            </Campo>
            <div className="flex justify-end">
              <Button type="submit" disabled={pendente}>
                {pendente ? <Loader2 className="animate-spin" /> : <CalendarClock />} Registrar novo prazo
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
