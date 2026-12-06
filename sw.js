const CACHE_NAME = 'courtdiscipline-cache-v8';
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
            await self.registration.periodicSync.register('cd-daily-reminders', {
              minInterval: 15 * 60 * 1000
            });
          } catch {
            // non supportato o non concesso
          }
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

async function showCourtNotification(title, body, tag = 'courtdiscipline-alert') {
  const options = {
    body: body || '',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag,
    renotify: true,
    vibrate: [240, 110, 240],
    data: { url: './index.html' }
  };
  await self.registration.showNotification(title || 'CourtDiscipline', options);
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SHOW_SYSTEM_NOTIFICATION') {
    event.waitUntil(showCourtNotification(data.title, data.body, data.tag));
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: '🎾 CourtDiscipline',
    body: 'Ricordati di aggiornare la tua routine e il diario di campo.',
    tag: 'cd-push-' + Date.now()
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }
  event.waitUntil(showCourtNotification(payload.title, payload.body, payload.tag));
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'cd-daily-reminders') {
    event.waitUntil(handleBackgroundReminderCheck());
  }
});

async function handleBackgroundReminderCheck() {
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const dayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (clients && clients.length > 0) {
    clients.forEach((client) => client.postMessage({ type: 'RUN_REMINDER_ENGINE' }));
  }

  // Fallback diretto quando l'app è chiusa (orario di default Diario Campo: 20:30)
  if (hhmm >= '20:30' && hhmm <= '21:15') {
    await showCourtNotification(
      '🎾 Diario Campo & Atletica (20:30)',
      'È ora di compilare il diario della giornata, l\'atletica e i voti in campo!',
      `cd-bg-court-${dayKey}`
    );
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./index.html');
    })
  );
});
