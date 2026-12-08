// Lets the app open without internet. Network first, so updates show up when online.
const CACHE = 'shop-v1';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'zxing.min.js', 'manifest.webmanifest', 'icon.png', 'logo.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
