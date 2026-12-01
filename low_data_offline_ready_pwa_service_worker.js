/**
 * ============================================================================
 * ОЙРХОН АЖИЛ (OIRKHON AJIL) — PWA SERVICE WORKER (LOW-DATA OPTIMIZED)
 * ============================================================================
 * Folder path: frontend/public/sw.js
 * - Caches static UI shell so screens open rapidly on slow 3G/4G connections.
 * - NEVER caches `/api/*` responses so exact addresses, active safety timers,
 *   and SOS escalations always stay fresh and strictly access-controlled.
 */

const CACHE_NAME = 'oirkhon-ajil-shell-v1';
const STATIC_ASSETS = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Never cache API calls (protects address privacy & live safety state)
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // Network-first with cache fallback for low-data resilience
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (event.request.method === 'GET' && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

// Handle foreground/supported Web Push check-in reminders (backed by real SMS/Voice)
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Ойрхон Ажил — Аюулгүй байдлын шалгалт',
    body: 'Апп руу орж "БИ ЗҮГЭЭР / I\'M OK" товчийг дарна уу.',
    url: '/?screen=activeJob'
  };

  try {
    if (event.data) {
      payload = { ...payload, ...event.data.json() };
    }
  } catch (_err) {
    // Fallback to default Mongolian safety message
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: 'oirkhon-safety-checkin',
      requireInteraction: true,
      data: { url: payload.url }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/?screen=activeJob';
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});