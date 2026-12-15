/* Avisos do painel: mostra a notificação e abre a ficha ao clicar. Não guarda nada em cache. */
self.addEventListener("push", (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(
    self.registration.showNotification(d.titulo || "Formulário enviado", {
      body: d.texto || "",
      tag: d.caminho,
      renotify: !!d.caminho,
      requireInteraction: true,
      data: { caminho: d.caminho || "/formularios" },
    })
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.caminho, self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(self.clients.openWindow(url.href));
});
