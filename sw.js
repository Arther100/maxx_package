/* MAXX Events service worker. Bump VERSION on every deploy that changes cached files. */
const VERSION = 'maxx-v10-2026-12-21';
const PRECACHE = [
  './', './index.html', './offline.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/favicon-48.png',
  './images/portfolio-1.webp', './images/portfolio-2.webp', './images/portfolio-3.webp',
  './images/portfolio-4.webp', './images/portfolio-5.webp', './images/portfolio-6.webp',
  './booking_form/', './admin/login.html', './admin/index.html', './admin/events.html',
  './admin/event-feed.html', './bookers-details.html', './admin/css/admin-nav.css',
  './admin/js/auth.js', './admin/js/offline-cache.js', './admin/js/admin-nav.js?v=20261221b', './admin/js/lead-alerts.js', './admin/js/dashboard.js',
  './admin/config.js', './admin/js/events.js', './admin/js/event-feed.js', './admin/css/admin-ui.css',
  './js/maxx-leads.js?v=20261221', './js/attribution.js', './js/packages.js?v=20261221', './css/maxx.css?v=20261221', './js/site.js?v=20261221', './images/hero-finished.webp', './images/hero-preview.webp'
];
// Third-party files the admin needs offline. Best effort: a CDN hiccup must not break install.
const OPTIONAL = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'];
// Never cache live data or form submissions.
const NEVER = [/supabase\.co/, /script\.google\.com/, /googleusercontent\.com/, /wa\.me/];
const CDN = [/fonts\.googleapis\.com/, /fonts\.gstatic\.com/, /unpkg\.com/, /cdn\.jsdelivr\.net/];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(PRECACHE).then(() => Promise.all(OPTIONAL.map((u) => c.add(u).catch(() => {})))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Pages: try the network, but on weak signal (venue halls) fall back to the saved copy after 4 s.
async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  const fallback = async () => (await cache.match(req, { ignoreSearch: true })) || cache.match('./offline.html');
  const live = fetch(req).then((res) => {
    if (res.ok) cache.put(req, res.clone());
    return res;
  });
  const slow = new Promise((resolve) => setTimeout(() => resolve('slow'), 4000));
  try {
    const first = await Promise.race([live, slow]);
    if (first !== 'slow') return first;
    const saved = await cache.match(req, { ignoreSearch: true });
    return saved || await live;   // nothing saved: keep waiting for the network
  } catch (err) {
    return fallback();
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

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './bookers-details.html', self.location.href).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url === url && 'focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
