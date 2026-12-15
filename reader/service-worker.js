const CACHE = 'living-papers-plus-v3';
const START = ['/', '/reader/app.js', '/reader/annotation-client.js', '/papers/demo/manifest', '/papers/demo/sections/sec:intro?view=static'];
const bundleUrls = async () => { const manifest = await (await fetch('/papers/demo/manifest')).json(); return [
  ...Object.values(manifest.artifacts).map(item => `/papers/demo/assets/${item.path}`),
  ...manifest.nodes.flatMap(node => node.outputs.static || []).map(item => `/papers/demo/assets/${item}`),
  ...manifest.nodes.filter(node => node.type === 'section').map(node => `/papers/demo/sections/${encodeURIComponent(node.id)}?view=static`)
]; };
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(async cache => { await cache.addAll(START); await cache.addAll(await bundleUrls()); }).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(caches.match(event.request).then(hit => hit || fetch(event.request).then(response => { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(event.request, copy)); return response; }).catch(() => caches.match('/papers/demo/sections/sec:intro?view=static'))));
});
