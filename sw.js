// Raise APP when any app file changes, and DATA when a Bible text changes.
const APP = 'duo-bible-app-3';
const DATA = 'duo-bible-data-1';
const APP_FILES = ['./', 'app.js', 'style.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/leather-cover.webp'];
const DATA_FILES = ['data/kjv.json', 'data/asv.json', 'data/nasb.json', 'data/niv.json'];

const fill = async (name, files) => {
  const cache = await caches.open(name);
  const missing = [];
  for (const f of files) if (!await cache.match(f)) missing.push(new Request(f, { cache: 'reload' }));
  await cache.addAll(missing);
};
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(Promise.all([fill(APP, APP_FILES), fill(DATA, DATA_FILES)]));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  // Other sites under the same github.io address share this storage, so only touch our own caches.
  for (const k of await caches.keys()) if (k.startsWith('duo-bible-') && k !== APP && k !== DATA) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const key = e.request.mode === 'navigate' ? './' : e.request;
    for (const name of [APP, DATA]) {
      const hit = await (await caches.open(name)).match(key, { ignoreSearch: true });
      if (hit) return hit;
    }
    return fetch(e.request);
  })());
});
