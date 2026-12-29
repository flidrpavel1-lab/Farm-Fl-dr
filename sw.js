// Při každém nasazení zvyšte verzi.
const VERSION = 'v1.1.0';
const CACHE = 'flidr-' + VERSION;
const XLS = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
const FILES = ['./', 'index.html', 'storage.js', 'manifest.json', XLS,
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE)
    .then(c => Promise.allSettled(FILES.map(f => c.add(new Request(f, { cache: 'reload' })))))
    .then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('flidr-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('message', e => { if (e.data === 'version') e.ports[0].postMessage(VERSION); });

// Network-first: nejdřív síť, bez připojení záloha z cache.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.url.endsWith('/sw.js')) return;
  if (new URL(req.url).hostname.endsWith('.supabase.co')) return; // data z databáze se nekešují
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req, new URL(req.url).origin === location.origin ? { cache: 'no-cache' } : {});
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      return (await cache.match(req, { ignoreSearch: true }))
        || (req.mode === 'navigate' && await cache.match('index.html'))
        || Response.error();
    }
  })());
});
