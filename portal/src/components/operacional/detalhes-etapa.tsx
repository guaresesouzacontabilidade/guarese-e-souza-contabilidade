"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { formatarDataHora } from "@/lib/formatos";
import { darItemComoRecebido, detalhesEtapa, type DetalhesEtapa, type ItemDetalhe } from "@/lib/operacional/detalhes";
import type { ChaveEtapa } from "@/lib/operacional/mapa";

const TOM = { perigo: "text-perigo", alerta: "text-alerta", ok: "text-sucesso" } as const;

function Linha({ i, aoRecebido }: { i: ItemDetalhe; aoRecebido?: () => void }) {
  const [abrir, setAbrir] = React.useState(false);
  const [obs, setObs] = React.useState("");
  const [pendente, iniciar] = React.useTransition();
  return (
    <li className="py-2">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0">
          {i.href ? (
            <Link href={i.href as never} className="font-medium hover:underline">
              {i.titulo}
            </Link>
          ) : (
            <span className="font-medium">{i.titulo}</span>
          )}
          {i.detalhe ? <span className={cn("block text-xs text-muted-foreground", i.tom ? TOM[i.tom] : "")}>{i.detalhe}</span> : null}
        </span>
        {i.itemChecklist && !abrir ? (
          <Button tamanho="sm" variante="fantasma" className="h-8 shrink-0 px-2" onClick={() => setAbrir(true)}>
            <CheckCheck /> Recebido
          </Button>
        ) : null}
      </div>
      {abrir && i.itemChecklist ? (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            iniciar(async () => {
              const r = await darItemComoRecebido(i.itemChecklist!, obs);
              if (r.ok) {
                toast.success(r.mensagem ?? "Pronto.");
                aoRecebido?.();
              } else toast.error(r.mensagem ?? "Não foi possível.");
            });
          }}
        >
          <Input
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            placeholder="Justificativa (se não houver arquivo conferido)"
            aria-label={`Justificativa para ${i.titulo}`}
            className="h-9 min-w-0 flex-1"
            maxLength={500}
          />
          <Button type="submit" tamanho="sm" disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : null} Confirmar
          </Button>
          <Button type="button" tamanho="sm" variante="fantasma" onClick={() => setAbrir(false)}>
            Cancelar
          </Button>
        </form>
      ) : null}
    </li>
  );
}

/** Painel da etapa: o que falta, o que já chegou e o histórico, buscados ao abrir. */
export function DetalhesDaEtapa({ empresaId, competencia, etapa }: { empresaId: string; competencia: string; etapa: ChaveEtapa }) {
  const router = useRouter();
  const [dados, setDados] = React.useState<DetalhesEtapa | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [versao, setVersao] = React.useState(0);

  React.useEffect(() => {
    let vivo = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDados(null);
    setErro(null);
    detalhesEtapa(empresaId, competencia, etapa)
      .then((r) => {
        if (!vivo) return;
        if (r.ok && r.dados) setDados(r.dados);
        else setErro(r.mensagem ?? "Não foi possível carregar.");
      })
      .catch(() => vivo && setErro("Sem conexão com o portal agora."));
    return () => {
      vivo = false;
    };
  }, [empresaId, competencia, etapa, versao]);

  if (erro) return <p className="text-sm text-perigo">{erro}</p>;
  if (!dados)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="detalhes-carregando">
        <Loader2 className="size-4 animate-spin" /> Carregando os detalhes…
      </p>
    );
  const atualizar = () => {
    setVersao((v) => v + 1);
    router.refresh();
  };
  return (
    <div className="space-y-4" data-testid="detalhes-etapa">
      {dados.faltam.length ? (
        <div>
          <p className="text-xs font-bold tracking-wide text-muted-foreground">O QUE FALTA ({dados.faltam.length})</p>
          <ul className="divide-y divide-border text-sm">
            {dados.faltam.map((i) => (
              <Linha key={i.id} i={i} aoRecebido={atualizar} />
            ))}
          </ul>
        </div>
      ) : null}
      {dados.feitos.length ? (
        <div>
          <p className="text-xs font-bold tracking-wide text-muted-foreground">{dados.rotuloFeitos.toUpperCase()}</p>
          <ul className="divide-y divide-border text-sm">
            {dados.feitos.map((i) => (
              <Linha key={i.id} i={i} />
            ))}
          </ul>
        </div>
      ) : null}
      {!dados.faltam.length && !dados.feitos.length ? <p className="text-sm text-muted-foreground">Nada registrado nesta etapa ainda.</p> : null}
      <div>
        <p className="text-xs font-bold tracking-wide text-muted-foreground">HISTÓRICO</p>
        {dados.historico.length ? (
          <ol className="mt-1 space-y-1.5 text-sm">
            {dados.historico.map((h, k) => (
              <li key={k} className="flex gap-2">
                <span className="shrink-0 text-xs text-muted-foreground numero">{formatarDataHora(h.quando)}</span>
                <span className="min-w-0">{h.texto}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">Sem registros.</p>
        )}
      </div>
    </div>
  );
}
