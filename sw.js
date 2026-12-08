/*
 * MiniPaint Studio — offline shell (service worker).
 *
 * The whole app lives in index.html. This file only keeps a copy of it so the
 * app opens with no connection. It should not need editing when index.html
 * changes: the page is always fetched fresh from the network first, and the
 * cached copy is used only when the network is missing or too slow.
 *
 * It never caches the sync JSON, user files, or anything from other sites.
 */
const CACHE = 'minipaint-shell-v10';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/icon.svg'
];
const NETWORK_TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('minipaint-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isAppPage(url) {
  const scope = new URL(self.registration.scope);
  return url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html';
}

async function tellClients(message) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage(message);
}

async function versionTag(response) {
  if (!response) return '';
  const etag = response.headers.get('etag') || response.headers.get('last-modified');
  if (etag) return etag;
  try {
    return String((await response.clone().text()).length);
  } catch {
    return '';
  }
}

// Network first for the app page, with a timeout and an offline fallback.
async function handlePage(event) {
  const cache = await caches.open(CACHE);
  const cacheKey = new URL('./', self.registration.scope).href;

  let servedFromCache = false;
  let networkAnswered = false;
  const network = fetch(event.request, { cache: 'no-cache' });
  network.then(() => { networkAnswered = true; }, () => {});

  // Refresh the offline copy in the background, without delaying the page.
  event.waitUntil(network.then(async (response) => {
    if (!response || !response.ok || response.type !== 'basic') return;
    const fresh = response.clone();
    const previous = await cache.match(cacheKey);
    const [oldTag, newTag] = await Promise.all([versionTag(previous), versionTag(fresh)]);
    await cache.put(cacheKey, fresh);
    // Only prompt when this launch was served the older cached copy.
    if (servedFromCache && previous && oldTag && newTag && oldTag !== newTag) {
      await tellClients({ type: 'minipaint-update-cached' });
    }
  }).catch(() => {}));

  const timeout = new Promise((resolve) => {
    setTimeout(async () => {
      if (networkAnswered) return;
      const cached = await cache.match(cacheKey);
      if (cached && !networkAnswered) {
        servedFromCache = true;
        resolve(cached);
      }
    }, NETWORK_TIMEOUT_MS);
  });

  try {
    return await Promise.race([network, timeout]);
  } catch {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    return new Response('<h1>MiniPaint Studio is offline</h1><p>Open it once while online so it can be saved for offline use.</p>', {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
  }
}

// Cache first for the small fixed shell files (icons, manifest).
async function handleShellAsset(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && response.type === 'basic') {
    const cache = await caches.open(CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(self.registration.scope)) return;

  if (isAppPage(url)) {
    event.respondWith(handlePage(event));
    return;
  }
  const rel = url.href.slice(self.registration.scope.length).split('?')[0];
  if (SHELL.includes('./' + rel)) {
    event.respondWith(handleShellAsset(request));
  }
  // Everything else (including the backup/ copy) goes straight to the network.
});
