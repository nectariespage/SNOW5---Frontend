/* Snow5 Service Worker Web Push & Periodic Background Sync Extension */

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Snow5 Carpathian Alert',
    body: 'New forecast snapshot available for Prahova & Brasov.',
    town: 'Sinaia Oras',
    url: '/',
    tag: 'snow5-alert',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'snow5-alert',
    renotify: true,
    data: {
      url: payload.url || `/?town=${encodeURIComponent(payload.town || 'Sinaia Oras')}`,
      town: payload.town,
    },
    actions: [
      { action: 'open', title: 'View Observatory' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.postMessage({ type: 'SNOW5_FOCUS_TOWN', town: event.notification.data?.town });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'snow5-forecast-refresh') {
    event.waitUntil(
      Promise.allSettled([
        fetch('/api/forecast?mode=minutecast&step_hours=72'),
        fetch('/api/cache'),
      ]).then(async (results) => {
        const cache = await caches.open('snow5-api-cache');
        for (const res of results) {
          if (res.status === 'fulfilled' && res.value.ok) {
            await cache.put(res.value.url, res.value.clone());
          }
        }
      })
    );
  }
});
