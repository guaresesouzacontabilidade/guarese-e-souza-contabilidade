import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatarCompetencia, formatarData } from "@/lib/formatos";
import { STATUS_DOCUMENTO } from "@/lib/rotulos";
import type { LinhaDocumento } from "./tabela-documentos";

const TOM: Record<string, string> = {
  neutro: "bg-muted text-muted-foreground",
  info: "bg-info-bg text-info-fg",
  sucesso: "bg-sucesso-bg text-sucesso-fg",
  alerta: "bg-alerta-bg text-alerta-fg",
  perigo: "bg-perigo-bg text-perigo-fg",
};

/** Visão em grade da central de documentos: um bloco por arquivo, com o tipo, a competência e a situação. */
export function GradeDocumentos({ linhas, base }: { linhas: LinhaDocumento[]; base: string }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {linhas.map((l) => {
        const ext = ((/\.([a-z0-9]{2,4})$/i.exec(l.nome)?.[1] ?? "") || "—").toUpperCase();
        const s = (l.status ? STATUS_DOCUMENTO[l.status] : null) ?? { rotulo: l.status ?? "—", tom: "neutro" as const };
        return (
          <li key={l.id}>
            <Link href={`${base}/${l.id}`} className="flex h-full flex-col rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/40">
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-12 w-10 shrink-0 place-items-center rounded-md border border-border bg-background text-[10px] font-semibold tracking-[0.04em] text-muted-foreground">{ext}</span>
                {l.direcao === "cliente" ? <span className={cn("inline-flex h-6 items-center rounded-md px-2 text-[11px] font-medium", TOM[s.tom])}>{s.rotulo}</span> : null}
              </div>
              <p className="mt-3 line-clamp-2 break-words text-sm font-medium text-titulo">{l.titulo || l.nome}</p>
              <p className="mt-1 text-xs text-muted-foreground">{l.categoria}</p>
              <p className="mt-auto pt-3 text-xs text-muted-foreground">
                {l.competencia ? `Competência ${formatarCompetencia(l.competencia)} · ` : ""}
                {formatarData(l.enviado_em)}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
