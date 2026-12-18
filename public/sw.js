// scripts/offline.mjs fills in the shell after Vite builds. Activate the
// whole release at once, once tabs using the previous release have closed.
const CACHE = 'stronk-BUILD_HASH';
const SHELL = [/* ASSETS */];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('stronk-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  const path = event.request.mode === 'navigate' ? '/index.html' : url.pathname;
  if (!SHELL.includes(path)) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(path)) ?? fetch(event.request)));
});
