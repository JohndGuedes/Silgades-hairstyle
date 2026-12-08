// Só no ambiente local (ng serve não gera o service worker do Angular): mostra as notificações do mesmo jeito.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  const { title, ...options } = e.data.json().notification;
  e.waitUntil(self.registration.showNotification(`[LOCAL] ${title}`, options));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.onActionClick.default.url, self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async ([c]) => {
      if (!c) return self.clients.openWindow(url);
      await c.focus();
      return c.navigate(url);
    }),
  );
});
