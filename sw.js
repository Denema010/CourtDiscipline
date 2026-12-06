const CACHE_NAME = 'courtdiscipline-cache-v9';
const CORE_ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(async () => {
        if ('periodicSync' in self.registration) {
          try {
            await self.registration.periodicSync.register('cd-all-reminders', {
              minInterval: 15 * 60 * 1000
            });
          } catch {}
        }
      })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
  );
});

async function showCourtNotification(title, body, tag = 'courtdiscipline-alert', url = './index.html') {
  const options = {
    body: body || '',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag,
    renotify: true,
    vibrate: [240, 110, 240],
    data: { url }
  };
  await self.registration.showNotification(title || 'CourtDiscipline', options);
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SHOW_SYSTEM_NOTIFICATION') {
    event.waitUntil(showCourtNotification(data.title, data.body, data.tag, data.url || './index.html'));
  }
});

// Riceve QUALSIASI notifica push dal server (compiti, routine, campo/atletica, sonno, ecc.) anche con app chiusa
self.addEventListener('push', (event) => {
  let payload = {
    title: '🎾 CourtDiscipline',
    body: 'Hai un nuovo promemoria attivo.',
    tag: 'cd-push-' + Date.now(),
    url: './index.html'
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || payload.body,
        tag: parsed.tag || ('cd-push-' + Date.now()),
        url: parsed.url || './index.html'
      };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(showCourtNotification(payload.title, payload.body, payload.tag, payload.url));
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'cd-all-reminders') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        if (clients && clients.length > 0) {
          clients.forEach((client) => client.postMessage({ type: 'RUN_ALL_REMINDERS' }));
        }
      })
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './index.html';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
