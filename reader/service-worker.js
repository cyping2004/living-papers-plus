const CACHE = 'living-papers-plus-v10';
const START = ['/', '/reader/app.js', '/reader/annotation-client.js', '/papers/demo/manifest', '/papers/demo/sections/sec:intro?view=static'];
const bundleUrls = async () => { const manifest = await (await fetch('/papers/demo/manifest')).json(); return [
  ...Object.values(manifest.artifacts).map(item => `/papers/demo/assets/${item.path}`),
  ...manifest.nodes.flatMap(node => node.outputs.static || []).map(item => `/papers/demo/assets/${item}`),
  ...manifest.nodes.filter(node => node.type === 'section').map(node => `/papers/demo/sections/${encodeURIComponent(node.id)}?view=static`)
]; };
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(async cache => { await cache.addAll(START); await cache.addAll(await bundleUrls()); }).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil((async () => { const keys = await caches.keys(); await Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))); await self.clients.claim(); })()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/compare/')) {
    event.respondWith(fetch(event.request));
    return;
  }
  event.respondWith((async () => { const cache = await caches.open(CACHE); const hit = await cache.match(event.request); if (hit) return hit; try { const response = await fetch(event.request); cache.put(event.request, response.clone()); return response; } catch { return cache.match('/papers/demo/sections/sec:intro?view=static'); } })());
});
