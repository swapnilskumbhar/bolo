// Network first, cache as fallback: the app shell still opens on a bad connection.
// Paths are relative so the same files work at / (Docker) and /bolo/ (GitHub Pages).
const CACHE = 'bolo-shell-v21';
const SHELL = ['./', 'styles.css', 'js/app.js', 'js/parser.js', 'js/store.js', 'js/speech.js', 'js/hybrid.js', 'js/storage.js', 'js/translit.js', 'js/commands.js', 'js/learn.js', 'js/parchi.js', 'js/ai-direct.js', 'js/ai-prompt.js', 'js/native.js', 'icon.svg', 'manifest.webmanifest'];
const HOME = new URL('./', self.location).href;

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  // Drop caches from older versions so an update is never hidden behind a stale copy.
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match(HOME))));
});
