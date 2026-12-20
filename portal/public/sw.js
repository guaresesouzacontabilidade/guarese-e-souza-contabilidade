/*
 * Catarinense Tech — service worker do aplicativo instalável.
 * 1) Avisos no aparelho (Web Push): mostra as notificações enviadas pelo
 *    servidor do portal e abre a página correspondente ao toque.
 * 2) Sem conexão: quando uma página não abre por falta de internet, mostra a
 *    página "Sem conexão" guardada no aparelho. Não guarda páginas nem dados
 *    da empresa em cache — só a página de aviso e o símbolo da marca.
 */
const CACHE = "catarinense-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll([OFFLINE, "/marca/simbolo.png"]))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (evento) =>
  evento.waitUntil(
    (async () => {
      for (const nome of await caches.keys()) if (nome.startsWith("catarinense-offline-") && nome !== CACHE) await caches.delete(nome);
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener("fetch", (evento) => {
  const req = evento.request;
  if (req.mode !== "navigate" || req.method !== "GET") return;
  evento.respondWith(
    fetch(req).catch(async () => {
      const salva = await caches.match(OFFLINE);
      return salva ?? new Response("Sem conexão com a internet.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }),
  );
});

function caminhoSeguro(url) {
  return typeof url === "string" && url.startsWith("/") && !url.startsWith("//") ? url : "/notificacoes";
}

self.addEventListener("push", (evento) => {
  let dados = {};
  try {
    dados = evento.data ? evento.data.json() : {};
  } catch {
    dados = { corpo: evento.data ? evento.data.text() : "" };
  }
  const titulo = typeof dados.titulo === "string" && dados.titulo ? dados.titulo : "Catarinense Tech";
  evento.waitUntil(
    self.registration.showNotification(titulo, {
      body: typeof dados.corpo === "string" ? dados.corpo : "",
      tag: typeof dados.tag === "string" ? dados.tag : undefined,
      icon: "/marca/icone-192.png",
      badge: "/marca/selo-96.png",
      lang: "pt-BR",
      timestamp: typeof dados.quando === "number" ? dados.quando : Date.now(),
      data: { url: caminhoSeguro(dados.url) },
    }),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const destino = new URL(caminhoSeguro(evento.notification.data && evento.notification.data.url), self.location.origin).href;
  evento.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const janela of janelas) {
        if (new URL(janela.url).origin === self.location.origin && "focus" in janela) {
          await janela.focus();
          if ("navigate" in janela) await janela.navigate(destino).catch(() => self.clients.openWindow(destino));
          return;
        }
      }
      await self.clients.openWindow(destino);
    })(),
  );
});
