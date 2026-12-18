/* global self, caches, fetch, URL, Request, shell */

const scope = self.registration.scope;
const cachePrefix = `sifu-shell:${scope}:`;
const cacheName = `${cachePrefix}${shell.revision}`;
const urls = new Set(shell.assets.map((asset) => new URL(asset, scope).href));
const indexUrl = new URL('index.html', scope).href;

/** Precaches every shell asset before the worker can activate. */
async function installShell() {
  const cache = await caches.open(cacheName);
  try {
    await cache.addAll(shell.assets.map((asset) => new Request(new URL(asset, scope), {
      cache: 'reload', integrity: shell.integrity[asset],
    })));
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
}

/** Removes superseded shell caches and takes control of open pages. */
async function activateShell() {
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
      .map((name) => caches.delete(name)),
  );
  await self.clients.claim();
}

/**
 * Serves a shell asset from the current cache, with a network fallback.
 * @param {string} url Absolute URL of a precached shell asset.
 * @returns {Promise<Response>} The response for the asset.
 */
async function readShellAsset(url) {
  if (typeof url !== 'string' || !urls.has(url)) {
    throw new TypeError('url must identify a precached shell asset.');
  }

  const cache = await caches.open(cacheName);
  return (await cache.match(url)) ?? fetch(url);
}

/** @param {ExtendableEvent} event The worker installation event. */
function handleInstall(event) {
  event.waitUntil(installShell());
}

/** @param {ExtendableEvent} event The worker activation event. */
function handleActivate(event) {
  event.waitUntil(activateShell());
}

/** @param {FetchEvent} event The browser request event. */
function handleFetch(event) {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  if (request.mode === 'navigate' && (request.url === scope || request.url === indexUrl)) {
    event.respondWith(readShellAsset(indexUrl));
  } else if (urls.has(request.url)) {
    event.respondWith(readShellAsset(request.url));
  }
}

// Only an explicitly selected, fully installed build may replace the active shell.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SIFU_BUILD_ID') {
    event.ports[0]?.postMessage(shell.buildId);
  } else if (event.data?.type === 'SIFU_ACTIVATE' && event.data.buildId === shell.buildId) {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener('install', handleInstall);
self.addEventListener('activate', handleActivate);
self.addEventListener('fetch', handleFetch);
