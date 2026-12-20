"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Camera, FolderUp, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";
import { guardarArquivosParaEnvio } from "@/lib/documentos/entrega-arquivos";

/**
 * Área de envio da central de documentos: arraste e solte vários arquivos,
 * escolha no aparelho ou fotografe pelo celular. Os arquivos seguem para a
 * tela de envio (competência, categoria e progresso de cada arquivo); enviar
 * não conclui a conferência — o escritório confere depois.
 */
export function AreaEnvio({ hrefEnviar }: { hrefEnviar: string }) {
  const router = useRouter();
  const [arrastando, setArrastando] = React.useState(false);
  const arquivos = React.useRef<HTMLInputElement>(null);
  const camera = React.useRef<HTMLInputElement>(null);
  const seguir = (lista: FileList | null, origem: "upload" | "camera") => {
    if (!lista?.length) return;
    guardarArquivosParaEnvio(Array.from(lista), origem);
    router.push(hrefEnviar);
  };
  return (
    <section
      aria-label="Enviar documentos"
      onDragOver={(e) => {
        e.preventDefault();
        setArrastando(true);
      }}
      onDragLeave={() => setArrastando(false)}
      onDrop={(e) => {
        e.preventDefault();
        setArrastando(false);
        seguir(e.dataTransfer.files, "upload");
      }}
      className={cn(
        "mb-5 flex flex-col items-start gap-4 rounded-2xl border border-dashed px-5 py-5 transition-colors sm:flex-row sm:items-center",
        arrastando ? "border-primary bg-secondary" : "border-input bg-card",
      )}
    >
      <UploadCloud className="size-8 shrink-0 text-primary" strokeWidth={1.5} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-titulo">{arrastando ? "Solte para enviar" : "Arraste os arquivos para cá"}</p>
        <p className="text-sm text-muted-foreground">Vários de uma vez (PDF, XML, planilhas, fotos). Na próxima tela você confere a competência e acompanha o envio de cada um.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => arquivos.current?.click()} className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover">
          <FolderUp className="size-4" /> Escolher arquivos
        </button>
        <button type="button" onClick={() => camera.current?.click()} className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-input px-4 text-sm font-medium hover:bg-muted sm:hidden">
          <Camera className="size-4" /> Fotografar
        </button>
      </div>
      <input ref={arquivos} type="file" multiple className="sr-only" aria-label="Escolher arquivos para enviar" onChange={(e) => seguir(e.target.files, "upload")} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Fotografar documento" onChange={(e) => seguir(e.target.files, "camera")} />
    </section>
  );
}
