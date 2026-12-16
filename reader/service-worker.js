const CACHE = 'living-papers-plus-v21';
const SHELL = [
  '/',
  '/reader/app.js',
  '/reader/annotation-client.js',
  '/reader/vendor/lp-runtime.js',
  '/reader/vendor/lp-runtime.manifest.json',
  '/reader/vendor/cdn/manifest.json',
  '/papers/demo/manifest'
];
const isNetworkOnly = pathname => pathname.startsWith('/sessions')
  || pathname === '/health'
  || pathname === '/metrics'
  || pathname.startsWith('/governance/report')
  || pathname.startsWith('/handoff')
  || /^\/papers\/[^/]+\/verify$/.test(pathname)
  || /\/nodes\/[^/]+\/render$/.test(pathname);

const cdnMirrorPath = url => {
  if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/npm/')) return `/reader/vendor/cdn/${url.pathname.slice(5)}`;
  if (url.hostname === 'cdn.observableusercontent.com' && url.pathname.startsWith('/npm/')) return `/reader/vendor/cdn/${url.pathname.slice(5)}`;
  return null;
};

const bundleUrls = async () => {
  try {
    const manifest = await (await fetch('/papers/demo/manifest')).json();
    const sectionIds = manifest.nodes.filter(node => node.type === 'section').map(node => node.id);
    return [
      ...Object.values(manifest.artifacts).map(item => `/papers/demo/assets/${item.path.split('/').map(encodeURIComponent).join('/')}`),
      ...manifest.nodes.flatMap(node => node.outputs.static || []).map(item => `/papers/demo/assets/${item.split('/').map(encodeURIComponent).join('/')}`),
      ...sectionIds.map(id => `/papers/demo/sections/${encodeURIComponent(id)}?view=static`),
      ...sectionIds.map(id => `/papers/demo/sections/${encodeURIComponent(id)}?view=desktop`)
    ];
  } catch { return []; }
};

const vendorUrls = async () => {
  try {
    const manifest = await (await fetch('/reader/vendor/cdn/manifest.json')).json();
    return (manifest.files || []).map(entry => entry.file);
  } catch { return []; }
};

const cacheMany = async (cache, urls, concurrency = 8) => {
  let index = 0;
  const worker = async () => {
    while (index < urls.length) {
      const url = urls[index++];
      await cache.add(url).catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, worker));
};

const fallbackStatic = async (cache, url) => {
  if (!url.pathname.includes('/sections/')) return null;
  const staticUrl = new URL(url);
  staticUrl.searchParams.set('view', 'static');
  return cache.match(staticUrl.pathname + staticUrl.search);
};

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cacheMany(cache, SHELL, 4);
  const [bundle, vendor] = await Promise.all([bundleUrls(), vendorUrls()]);
  await cacheMany(cache, [...vendor, ...bundle]);
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    // Any dependency URL still pointing at a CDN resolves to the cached local mirror.
    const mirror = cdnMirrorPath(url);
    if (!mirror) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(mirror);
      if (cached) return cached;
      try { return await fetch(event.request); } catch { return Response.error(); }
    })());
    return;
  }
  const pathname = url.pathname;
  // Session, collaboration, metrics, handoff and verification traffic must never be served stale from cache.
  if (isNetworkOnly(pathname)) return;
  if (pathname === '/reader/service-worker.js' || pathname.startsWith('/compare/')) return;
  const isNavigation = event.request.mode === 'navigate';
  const isFreshHtml = pathname.startsWith('/papers/') && (pathname.endsWith('/manifest') || pathname.includes('/sections/'));
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (isNavigation || isFreshHtml) {
      try {
        const response = await fetch(event.request);
        const view = url.searchParams.get('view') || 'desktop';
        const cacheable = pathname.endsWith('/manifest') || ['desktop', 'static'].includes(view);
        if (response.ok && response.type === 'basic' && cacheable) cache.put(event.request, response.clone());
        return response;
      } catch {
        const cached = await cache.match(event.request)
          || (isFreshHtml && pathname.endsWith('/manifest') ? await cache.match(event.request, { ignoreSearch: true }) : null);
        if (cached) return cached;
        if (isFreshHtml) {
          const fallback = await fallbackStatic(cache, url);
          if (fallback) return fallback;
        }
        if (isNavigation) { const shell = await cache.match('/'); if (shell) return shell; }
        return Response.error();
      }
    }
    const cached = await cache.match(event.request);
    if (cached) return cached;
    try {
      const response = await fetch(event.request);
      if (response.ok && response.type === 'basic') cache.put(event.request, response.clone());
      return response;
    } catch {
      if (pathname.includes('/sections/')) {
        const fallback = await fallbackStatic(cache, url);
        if (fallback) return fallback;
      }
      return Response.error();
    }
  })());
});
