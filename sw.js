// Online kommt immer die aktuelle Fassung, ohne (oder mit sehr langsamem) Netz die gespeicherte.
const CACHE = 'darts-counter';
const FILES = ['./', 'css/app.css', 'js/app.js', 'js/engine.js', 'js/checkout.js', 'js/store.js', 'js/board.js', 'js/caller.js', 'js/clips.js', 'audio/caller.json', 'audio/caller.bin',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
  'fonts/barlow-latin-500-normal.woff2', 'fonts/barlow-latin-700-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const network = fetch(request, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(request, res.clone());
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  const cached = () => caches.match(request, { ignoreSearch: true });
  const timeout = new Promise((resolve) => { setTimeout(resolve, 2500); }).then(cached);
  e.respondWith(Promise.race([network, timeout.then((hit) => hit ?? network)])
    .catch(async () => (await cached()) ?? Response.error()));
});
