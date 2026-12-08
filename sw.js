// Lets the installed game start without internet. Online it always asks for the newest files first, so everyone plays the same version.
const CACHE = 'broken-flight';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const q = e.request, url = new URL(q.url), page = q.mode === 'navigate' && ['', 'index.html'].includes(url.pathname.split('/').pop());
  if (q.method !== 'GET' || url.origin !== location.origin) return;
  const key = page ? './' : url.origin + url.pathname;      // ?room=... is the same page
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try { const r = await fetch(q.mode === 'navigate' ? q : new Request(q, { cache: 'no-cache' })); if (r.ok) e.waitUntil(c.put(key, r.clone()).catch(() => {})); return r; }
    catch (err) { const r = await c.match(key); if (r) return r; throw err; }
  })());
});
