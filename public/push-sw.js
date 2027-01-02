/* Shows notifications. Loaded by the service worker (see workbox.importScripts in vite.config.ts). */
self.addEventListener('push', (event) => {
  let m = {};
  try {
    m = event.data.json();
  } catch {
    /* an empty or unreadable message still has to show something */
  }
  event.waitUntil(
    self.registration.showNotification(m.title || 'ClutchBoard', {
      body: m.body || 'Open the app to see what’s new.',
      icon: '/icons/icon-192.png',
      data: { url: m.url },
      ...(m.tag ? { tag: m.tag, renotify: true } : {}),
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let url = new URL(event.notification.data?.url || '/', self.location.origin);
  if (url.origin !== self.location.origin) url = new URL('/', self.location.origin);
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (open.length) {
        const page = await open[0].focus().catch(() => open[0]);
        const moved = await page.navigate(url.href).catch(() => null);
        if (moved) return;
      }
      await self.clients.openWindow(url.href);
    })(),
  );
});
