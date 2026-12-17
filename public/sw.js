const CACHE_NAME = 'pixel-studio-wasm-v1';

const IMMUTABLE_PATTERNS = [
  /\.wasm(\.bin)?$/i,
  /\.part-[a-z]{2}$/i,
  /figcraft-web-[0-9a-f]+\.js$/i,
  /photocraft-web(-boot-[0-9a-f]+)?\.js$/i,
  /\/snippets\//i,
];

function isCacheableAsset(url) {
  return IMMUTABLE_PATTERNS.some((re) => re.test(url.pathname));
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('pixel-studio-wasm-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (!isCacheableAsset(url)) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok) {
        cache.put(event.request, response.clone()).catch(() => {});
      }
      return response;
    })
  );
});
