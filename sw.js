// Service worker: shows chat notices, opens the right chat and keeps shared texts off the server. No offline cache on purpose,
// so a new app version is always live right away.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Something shared to the app arrives as an address with the text in it. The server only gets the plain page for it, so
// the text stays on the device (the page reads it from its own address, see takeShare in js/app.js). Nothing is cached.
const SHARE = ['share_url', 'share_text', 'share_title']; // same as SHARE_KEYS in js/share.js
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  const url = new URL(event.request.url);
  const scope = self.registration.scope;
  if (url.origin + url.pathname !== scope || !SHARE.some((key) => url.searchParams.has(key))) return;
  event.respondWith(fetch(scope, { credentials: 'same-origin', referrerPolicy: 'no-referrer' }));
});

const APPLE = /iPhone|iPad|iPod|Macintosh/.test(self.navigator.userAgent) && !/Chrome|Android/.test(self.navigator.userAgent);

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const title = data.title || 'Wunschliste';
  const options = {
    body: data.body || 'Neue Nachricht im Chat',
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    tag: data.tag || 'wunschliste',
    renotify: true,
    data: { url: data.url || '#/chats' },
  };
  event.waitUntil((async () => {
    // Someone is looking at the app right now: no notice needed (Apple wants one every time, though).
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!APPLE && open.some((client) => client.visibilityState === 'visible' && client.focused)) return;
    await self.registration.showNotification(title, options);
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const hash = event.notification.data?.url || '#/chats';
  const target = new URL(hash, self.registration.scope).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = open.find((c) => c.url.startsWith(self.registration.scope));
    if (client) {
      client.postMessage({ type: 'open', url: hash });
      return client.focus();
    }
    return self.clients.openWindow(target);
  })());
});
