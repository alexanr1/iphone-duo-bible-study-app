// Raise APP when any app file changes, and DATA when a Bible text changes.
const APP = 'duo-bible-app-11';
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
  const old = (await caches.keys()).filter(k => k.startsWith('duo-bible-') && k !== APP && k !== DATA);
  for (const k of old) await caches.delete(k);
  await self.clients.claim();
  // Versions 1 to 5 kept showing the saved copy until the next launch, so move them on now.
  if (old.some(k => /^duo-bible-app-[1-5]$/.test(k)))
    for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const key = e.request.mode === 'navigate' ? './' : e.request;
    const text = await (await caches.open(DATA)).match(key, { ignoreSearch: true });
    if (text) return text;
    // App files: the newest copy when online, the saved copy when offline or slow.
    const cache = await caches.open(APP);
    const saved = await cache.match(key, { ignoreSearch: true });
    if (!saved) return fetch(e.request);
    const url = new URL(key === './' ? './' : e.request.url, self.registration.scope).href;
    const fresh = fetch(url, { cache: 'no-cache' }).then(async r => {
      if (!r.ok) return saved;
      await cache.put(key, r.clone());
      return r;
    }).catch(() => saved);
    e.waitUntil(fresh);
    return Promise.race([fresh, new Promise(r => setTimeout(r, 2500, saved))]);
  })());
});
