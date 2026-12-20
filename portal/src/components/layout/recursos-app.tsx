"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CloudOff, Loader2, RefreshCw, Wifi } from "lucide-react";
import { conferirDonoRascunhos } from "@/lib/rascunho";

const VERSAO_LOCAL = process.env.NEXT_PUBLIC_VERSAO_APP ?? "local";
const MINUTOS_VERSAO = 15;

function modoAplicativo() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: minimal-ui)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Recursos do aplicativo instalável, em todas as telas do portal:
 * - registra o service worker (página "Sem conexão" e avisos no aparelho);
 * - avisa quando a internet cai (os dados na tela podem estar desatualizados)
 *   e quando volta (oferece atualizar);
 * - avisa quando sai uma versão nova do portal, sem recarregar sozinho;
 * - no aplicativo instalado, puxar a tela para baixo no topo atualiza os dados
 *   e deslizar da borda esquerda volta para a tela anterior;
 * - os rascunhos guardados no aparelho são de quem está usando agora.
 */
export function RecursosApp({ usuarioId }: { usuarioId: string }) {
  const router = useRouter();
  const [online, setOnline] = React.useState(true);
  const [voltou, setVoltou] = React.useState(false);
  const [novaVersao, setNovaVersao] = React.useState(false);
  const [puxando, setPuxando] = React.useState(0);
  const [atualizando, setAtualizando] = React.useState(false);

  React.useEffect(() => {
    conferirDonoRascunhos(usuarioId);
  }, [usuarioId]);

  // Service worker (o mesmo dos avisos no aparelho)
  React.useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);

  // Conexão
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOnline(navigator.onLine);
    let t: number | undefined;
    const caiu = () => {
      setOnline(false);
      setVoltou(false);
    };
    const volta = () => {
      setOnline(true);
      setVoltou(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => setVoltou(false), 12_000);
    };
    window.addEventListener("offline", caiu);
    window.addEventListener("online", volta);
    return () => {
      window.removeEventListener("offline", caiu);
      window.removeEventListener("online", volta);
      window.clearTimeout(t);
    };
  }, []);

  // Versão nova publicada
  React.useEffect(() => {
    if (VERSAO_LOCAL === "local") return;
    let vivo = true;
    const conferir = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const r = await fetch("/api/versao", { cache: "no-store" });
        const { versao } = (await r.json()) as { versao?: string };
        if (vivo && versao && versao !== "local" && versao !== VERSAO_LOCAL) setNovaVersao(true);
      } catch {
        /* sem conexão: confere na próxima vez */
      }
    };
    const id = window.setInterval(conferir, MINUTOS_VERSAO * 60_000);
    document.addEventListener("visibilitychange", conferir);
    return () => {
      vivo = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", conferir);
    };
  }, []);

  // Puxar para atualizar (só no aplicativo instalado; o navegador já tem o seu)
  React.useEffect(() => {
    if (!modoAplicativo()) return;
    let inicio: number | null = null;
    let distancia = 0;
    const ignorar = (alvo: EventTarget | null) =>
      alvo instanceof Element && Boolean(alvo.closest('[role="dialog"], [data-sem-puxar], input, textarea, select, [contenteditable="true"]'));
    const comecar = (e: TouchEvent) => {
      inicio = window.scrollY <= 0 && e.touches.length === 1 && !ignorar(e.target) ? e.touches[0].clientY : null;
      distancia = 0;
    };
    const mover = (e: TouchEvent) => {
      if (inicio === null) return;
      distancia = Math.max(0, e.touches[0].clientY - inicio);
      if (window.scrollY > 0) {
        inicio = null;
        distancia = 0;
      }
      setPuxando(Math.min(distancia, 110));
    };
    const soltar = () => {
      if (inicio !== null && distancia > 80) {
        setAtualizando(true);
        React.startTransition(() => router.refresh());
        window.setTimeout(() => setAtualizando(false), 1200);
      }
      inicio = null;
      distancia = 0;
      setPuxando(0);
    };
    window.addEventListener("touchstart", comecar, { passive: true });
    window.addEventListener("touchmove", mover, { passive: true });
    window.addEventListener("touchend", soltar);
    window.addEventListener("touchcancel", soltar);
    return () => {
      window.removeEventListener("touchstart", comecar);
      window.removeEventListener("touchmove", mover);
      window.removeEventListener("touchend", soltar);
      window.removeEventListener("touchcancel", soltar);
    };
  }, [router]);

  // Voltar deslizando da borda esquerda (só no aplicativo instalado, que não tem a barra do navegador)
  React.useEffect(() => {
    if (!modoAplicativo()) return;
    let inicio: { x: number; y: number } | null = null;
    const comecar = (e: TouchEvent) => {
      const t = e.touches[0];
      inicio = e.touches.length === 1 && t.clientX <= 24 && !(e.target instanceof Element && e.target.closest('[role="dialog"], [data-sem-puxar]')) ? { x: t.clientX, y: t.clientY } : null;
    };
    const soltar = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (inicio && t && t.clientX - inicio.x > 90 && Math.abs(t.clientY - inicio.y) < 50 && window.history.length > 1) router.back();
      inicio = null;
    };
    window.addEventListener("touchstart", comecar, { passive: true });
    window.addEventListener("touchend", soltar);
    return () => {
      window.removeEventListener("touchstart", comecar);
      window.removeEventListener("touchend", soltar);
    };
  }, [router]);

  const aviso = !online
    ? { icone: <CloudOff className="size-4 shrink-0 text-alerta" />, texto: "Sem conexão. Os dados na tela podem estar desatualizados; o que você escrever fica guardado neste aparelho.", acao: null }
    : voltou
      ? {
          icone: <Wifi className="size-4 shrink-0 text-primary" />,
          texto: "A conexão voltou.",
          acao: { rotulo: "Atualizar os dados", fazer: () => (setVoltou(false), router.refresh()) },
        }
      : novaVersao
        ? {
            icone: <RefreshCw className="size-4 shrink-0 text-primary" />,
            texto: "Há uma versão nova do portal.",
            acao: { rotulo: "Atualizar agora", fazer: () => window.location.reload() },
          }
        : null;

  return (
    <>
      {puxando > 0 || atualizando ? (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.5rem)] z-[60] flex justify-center"
          style={{ transform: `translateY(${atualizando ? 24 : puxando / 2}px)`, opacity: atualizando ? 1 : Math.min(1, puxando / 80) }}
        >
          <span className="grid size-9 place-items-center rounded-full border border-border bg-card shadow-md">
            {atualizando ? <Loader2 className="size-4 animate-spin text-primary" /> : <RefreshCw className="size-4 text-primary" style={{ transform: `rotate(${puxando * 3}deg)` }} />}
          </span>
        </div>
      ) : null}
      {aviso ? (
        <div
          role="status"
          data-testid="aviso-app"
          className="nao-imprimir fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.5rem)] z-[60] mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm shadow-md"
        >
          {aviso.icone}
          <span>{aviso.texto}</span>
          {aviso.acao ? (
            <button type="button" onClick={aviso.acao.fazer} className="ml-1 shrink-0 font-semibold text-primary underline-offset-2 hover:underline">
              {aviso.acao.rotulo}
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
