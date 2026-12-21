/* MAXX Events service worker. Bump VERSION on every deploy that changes cached files. */
const VERSION = 'maxx-v1-2026-12-21';
const PRECACHE = [
  './', './index.html', './offline.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/favicon-48.png',
  './images/portfolio-1.webp', './images/portfolio-2.webp', './images/portfolio-3.webp',
  './images/portfolio-4.webp', './images/portfolio-5.webp', './images/portfolio-6.webp',
  './booking_form/', './admin/login.html'
];
// Never cache live data or form submissions.
const NEVER = [/supabase\.co/, /script\.google\.com/, /googleusercontent\.com/, /wa\.me/];
const CDN = [/fonts\.googleapis\.com/, /fonts\.gstatic\.com/, /unpkg\.com/, /cdn\.jsdelivr\.net/];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(req, { ignoreSearch: true })) || cache.match('./offline.html');
  }
}
async function staleWhileRevalidate(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  const live = fetch(req).then((res) => {
    if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
    return res;
  }).catch(() => hit);
  return hit || live;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url;
  if (NEVER.some((r) => r.test(url))) return;
  const sameOrigin = new URL(url).origin === self.location.origin;
  if (!sameOrigin && !CDN.some((r) => r.test(url))) return;
  if (req.mode === 'navigate') { e.respondWith(networkFirst(req)); return; }
  e.respondWith(staleWhileRevalidate(req));
});
