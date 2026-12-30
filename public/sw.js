'use strict';
/* Live Ludo service worker — offline app shell only.
   HTML/CSS/JS are NETWORK-FIRST so a theme/update can never be
   served stale from cache (owner saw old board from cached files);
   cached copies are only an offline fallback. Icons/manifest are
   cache-first. Multiplayer/video still need internet. */
const CACHE = 'live-ludo-shell-v58';
const SHELL = [
  './',
  'index.html',
  'style.css?v=20261230-58',
  'app.js?v=20261230-58',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'developer.jpg','avatar1.jpg','avatar2.jpg','avatar3.jpg','avatar4.jpg',
  'dice.png','dice-2.png','dice-3.png','dice-4.png','dice-5.png','dice-6.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isCode = event.request.mode === 'navigate' ||
    /\.(html|css|js)$/.test(url.pathname);
  if (isCode) {
    // Network first, no HTTP cache: fresh theme every visit online.
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(event.request, { ignoreSearch: true })
          .then(hit => hit || caches.match('index.html')))
    );
    return;
  }
  // Icons/manifest: cache first, refresh in background.
  event.respondWith(
    caches.match(event.request).then(cached => {
      const network = fetch(event.request)
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
