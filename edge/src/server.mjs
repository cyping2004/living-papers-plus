import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import QRCode from 'qrcode';
import * as Y from 'yjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const root = path.resolve(process.env.BUNDLE_ROOT || path.join(projectRoot, 'bundles'));
const readerRoot = path.join(projectRoot, 'reader');
const governanceRoot = path.join(projectRoot, 'governance');
const port = Number(process.env.PORT || 3000), cache = new Map(), logs = [];
const maxCacheEntries = Number(process.env.EDGE_CACHE_ENTRIES || 64);
const sessionFile = process.env.SESSION_DB || '/tmp/living-papers-plus/sessions.sqlite';
mkdirSync(path.dirname(sessionFile), { recursive: true });
const db = new DatabaseSync(sessionFile);
db.exec('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS annotation_docs (session_id TEXT PRIMARY KEY, update_blob BLOB NOT NULL, updated_at TEXT NOT NULL)');
const mime = file => ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.pdf': 'application/pdf', '.png': 'image/png', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream');
const send = (res, status, type, body, headers = {}) => { res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...headers }); res.end(body); };
const json = (res, status, value) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(value));
const safePart = value => /^[a-zA-Z0-9._:-]+$/.test(value) ? value : null;
const safeFile = async (base, parts) => { const file = path.resolve(base, ...parts); if (!file.startsWith(`${base}${path.sep}`) && file !== base) throw new Error('invalid path'); await stat(file); return file; };
const bundleDir = id => safeFile(root, [id, '0.1.0']);
const manifest = async id => JSON.parse(await readFile(path.join(await bundleDir(id), 'manifest.json'), 'utf8'));
const put = (key, value) => { cache.delete(key); cache.set(key, value); if (cache.size > maxCacheEntries) cache.delete(cache.keys().next().value); return value; };
const sessionCount = () => db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count;
const getSession = id => { const row = db.prepare('SELECT payload FROM sessions WHERE id = ?').get(id); return row ? JSON.parse(row.payload) : null; };
const saveSession = session => db.prepare('INSERT OR REPLACE INTO sessions (id, payload, updated_at) VALUES (?, ?, ?)').run(session.sessionId, JSON.stringify(session), session.updatedAt);
const annotationState = id => db.prepare('SELECT update_blob FROM annotation_docs WHERE session_id = ?').get(id)?.update_blob;
const saveAnnotations = (id, update) => db.prepare('INSERT OR REPLACE INTO annotation_docs (session_id, update_blob, updated_at) VALUES (?, ?, ?)').run(id, Buffer.from(update), new Date().toISOString());
const validSession = value => value && typeof value.paperId === 'string' && typeof value.paperVersion === 'string' && value.position && typeof value.position.nodeId === 'string' && Number.isInteger(value.position.offset) && value.position.offset >= 0 && value.variables && typeof value.variables === 'object' && Array.isArray(value.annotations) && typeof value.device === 'string';
const body = request => new Promise((resolve, reject) => { let raw = ''; request.on('data', part => { raw += part; if (raw.length > 1e6) reject(new Error('too large')); }); request.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('invalid JSON')); } }); request.on('error', reject); });
const render = (id, source, view, node) => {
  const base = `<base href="/papers/${encodeURIComponent(id)}/assets/">`;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const assetHref = (id, file) => `/papers/${encodeURIComponent(id)}/assets/${String(file).split('/').map(encodeURIComponent).join('/')}`;
const shotCaption = file => { const curve = /curve-n(\d+)/.exec(file); if (curve) return `n = ${curve[1]}`; if (file.includes('knitr')) return 'R 分析图'; return file.split('/').pop(); };
const withClass = (attrs, name) => /class="/.test(attrs) ? attrs.replace(/class="([^"]*)"/, `class="$1 ${name}"`) : `${attrs} class="${name}"`;
const banner = (kind, title, detail) => `<div class="lp-banner lp-banner-${kind}"><b>${title}</b><span>${detail}</span></div>`;
const bannerCss = '.lp-banner{display:flex;gap:.7rem;align-items:baseline;flex-wrap:wrap;margin:0;padding:.72rem 1rem;font:600 13px/1.45 "Segoe UI",system-ui}.lp-banner span{font-weight:500}.lp-banner-desktop{background:#102a36;color:#f4f7f8}.lp-banner-desktop b{color:#e8a317;letter-spacing:.08em}.lp-banner-desktop span{color:#d5e2ea}.lp-banner-mobile{background:#121a22;color:#f4f7f8}.lp-banner-mobile b{color:#8fd0c6;letter-spacing:.08em}.lp-banner-mobile span{color:#d5e2ea}.lp-banner-assistive{background:#1c140c;color:#fff6e8}.lp-banner-assistive b{color:#ffd27a;letter-spacing:.08em}';
const prepare = (id, source, { strip, viewClass, style, bannerHtml, articleHtml, label }) => {
  const base = `<base href="/papers/${encodeURIComponent(id)}/assets/">`;
  let html = strip ? source.replace(/<script[\s\S]*?<\/script>/gi, '') : source;
  html = html.replace(/<head([^>]*)>/i, `<head$1>${base}`);
  html = html.replace(/<\/head>/i, `<style>${bannerCss}${style}</style></head>`);
  html = html.replace(/<body([^>]*)>/i, (_, attrs) => `<body${withClass(attrs, viewClass)}>${bannerHtml}`);
  if (label != null) html = html.replace(/<article([^>]*)>/i, (_, attrs) => `<article aria-label="${escapeHtml(label)}"${attrs}>${articleHtml || ''}`);
  return html;
};
const renderStatic = (id, node, data, source = '') => {
  const pdf = data?.artifacts?.pdf?.path || 'demo-static.pdf';
  const title = data?.title || source.match(/<h1[^>]*>([^<]+)<\/h1>/i)?.[1]?.trim() || data?.paperId || id;
  const builtAt = String(data?.builtAt || '').replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
  const files = [...new Set((data?.nodes || []).flatMap(item => item.outputs?.static || []))];
  const shots = files.map(file => `<figure><img src="${assetHref(id, file)}" alt="${escapeHtml(shotCaption(file))}"><figcaption>${escapeHtml(shotCaption(file))}</figcaption></figure>`).join('') || '<p class="empty">这一版没有预先生成的图片。</p>';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · 静态归档</title><style>
body{margin:0;background:#e7dcc8;color:#2a2118;font:16px/1.55 Georgia,"Palatino Linotype","Songti SC",serif}
.sheet{max-width:760px;margin:28px auto;background:#fbf7ef;border:1px solid #c9b89a;box-shadow:0 18px 40px #3a2a141f;padding:28px 32px 36px}
.stamp{display:inline-block;margin:0 0 12px;padding:.2rem .55rem;border:2px solid #8a5a2b;color:#8a5a2b;letter-spacing:.14em;font:700 12px/1.2 "Segoe UI",system-ui}
h1{margin:.2rem 0 .4rem;font-size:1.8rem;font-weight:700}
.meta{margin:0 0 1rem;color:#6d5844;font:14px/1.5 "Segoe UI",system-ui}
a.pdf{display:inline-block;margin:.4rem 0 1.2rem;padding:.7rem 1rem;background:#2a2118;color:#fbf7ef;text-decoration:none;font:600 15px/1 "Segoe UI",system-ui}
.shots{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}
figure{margin:0;background:#fff;border:1px solid #e2d5c3;padding:8px}
img{width:100%;height:auto;display:block}
figcaption{margin-top:6px;font:13px/1.3 "Segoe UI",system-ui;color:#6d5844}
.empty{color:#6d5844}
</style></head><body><main class="sheet"><p class="stamp">静态归档</p><h1>${escapeHtml(title)}</h1><p class="meta">${escapeHtml(data?.paperId || id)} @ ${escapeHtml(data?.version || '0.1.0')} · 当前节点 ${escapeHtml(node.label)} · 构建于 ${escapeHtml(builtAt)}</p><p>动态图不可用时打开这一页。下面是构建期已经算好的图片，PDF 是同一版的归档快照。</p><p><a class="pdf" href="${assetHref(id, pdf)}">打开 PDF 快照</a></p><div class="shots">${shots}</div></main></body></html>`;
};
const render = (id, source, view, node, data) => {
  if (view === 'static') return renderStatic(id, node, data, source);
  const desktopStyle = '.lp-desktop article:has(aside.barnes-hut){width:auto!important;max-width:100%!important;margin-left:0!important;margin-right:0!important}aside.barnes-hut{position:static!important;float:right!important;clear:right!important;width:min(320px,34%)!important;max-width:34%!important;margin:.25rem 0 1rem 1.25rem!important;top:auto!important;z-index:auto!important}aside.barnes-hut .quadtree,aside.barnes-hut .quad{padding-top:0!important;margin-top:0!important}aside.barnes-hut barnes-hut,aside.barnes-hut .quad,aside.barnes-hut .quadtree{display:block;width:100%!important;max-width:100%!important;height:auto!important}aside.barnes-hut svg{width:100%!important;max-width:100%!important;height:auto!important}';
  if (view === 'desktop') return prepare(id, source, { strip: false, viewClass: 'lp-desktop', style: desktopStyle, bannerHtml: banner('desktop', '桌面交互', '版式保持原论文网页，脚本仍在本页执行'), label: null });
  if (view === 'mobile') return prepare(id, source, {
    strip: true, viewClass: 'lp-mobile', bannerHtml: banner('mobile', '窄屏阅读', '脚本已移除，交互位置不再计算'), label: node.label,
    style: '.lp-mobile{background:#d5dee6!important;overflow-x:hidden!important}.lp-mobile article{width:min(430px,calc(100% - 28px))!important;max-width:100%!important;margin:14px auto 28px!important;padding:22px 18px 32px!important;background:#fff!important;border-radius:28px!important;box-shadow:0 16px 40px #10202c33!important;font-size:17px!important;line-height:1.65!important;overflow-wrap:anywhere}.lp-mobile .margin,.lp-mobile article aside,.lp-mobile figure,.lp-mobile pre,.lp-mobile .page{float:none!important;width:auto!important;max-width:100%!important;margin:1rem 0!important}.lp-mobile img,.lp-mobile canvas,.lp-mobile svg{max-width:100%!important;height:auto!important}.lp-mobile cell-view:empty::before{content:"交互已关闭";display:block;margin:.6rem 0;padding:.85rem .9rem;border-radius:12px;background:#e7eef3;color:#3d5160;font:600 14px/1.4 "Segoe UI",system-ui}.lp-mobile cell-view[inline]:empty::before,.lp-mobile cell-view[inline="true"]:empty::before{display:inline;padding:.1rem .45rem;border-radius:999px}'
  });
  const notes = [...new Set((data?.nodes || []).map(item => item.outputs?.assistive?.altText).filter(Boolean))];
  const assistive = (notes.length ? notes : ['这篇内容没有单独的图表说明。']).map(text => `<aside class="lp-note" aria-label="图表说明"><strong>图表说明：</strong> ${escapeHtml(text)}</aside>`).join('');
  return prepare(id, source, {
    strip: true, viewClass: 'lp-assistive', bannerHtml: banner('assistive', '辅助阅读', '大字高对比，图表说明放在正文之前'), articleHtml: assistive, label: node.label,
    style: '.lp-assistive{background:#fff6e8!important;color:#1c140c!important;font:21px/1.75 Georgia,"Palatino Linotype","Songti SC",serif!important;overflow-x:hidden!important}.lp-assistive article{width:min(68ch,calc(100% - 2rem))!important;max-width:100%!important;margin:1rem auto 2rem!important;padding:0 0 2rem!important;background:transparent!important}.lp-assistive h1,.lp-assistive h2{border-bottom:3px solid #1c140c!important;font-size:1.55rem!important}.lp-assistive a{color:#9a3412!important;font-weight:700!important;text-decoration:underline!important}.lp-assistive a:focus{outline:3px solid #9a3412!important;outline-offset:3px}.lp-assistive article aside.lp-note{float:none!important;clear:both!important;width:auto!important;max-width:100%!important;position:static!important;display:block!important;margin:0 0 1rem!important;padding:1rem 1.1rem!important;background:#1c140c!important;color:#fff6e8!important;border-radius:14px!important;font:18px/1.55 "Segoe UI",system-ui!important}.lp-assistive article aside.lp-note strong{color:#ffd27a}.lp-assistive .margin,.lp-assistive figure,.lp-assistive pre,.lp-assistive .page{float:none!important;width:auto!important;max-width:100%!important;margin:1rem 0!important}'
  });
const handoffPage = (id, target) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>继续阅读</title><main><h1>继续阅读</h1><p>请在另一台设备打开此链接或扫描二维码。</p><p><a href="${target}">${target}</a></p>${id}</main>`;

const handoffPage = (id, target) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>继续阅读</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e2420;color:#f3f6f4;font:16px/1.5 "Segoe UI",system-ui}main{width:min(32rem,calc(100% - 2rem));background:#14302b;border:1px solid #ffffff22;border-radius:18px;padding:1.4rem}h1{margin:0 0 .4rem;font-size:1.4rem}a{color:#e8a317}svg{display:block;margin:1rem auto;background:#fff;border-radius:12px}</style></head><body><main><h1>在另一台设备继续</h1><p>打开下面的链接，或扫描二维码。阅读位置和批注属于同一个会话。</p><p><a href="${target}">${target}</a></p>${id}</main></body></html>`;
  const start = performance.now(), url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/health') return json(res, 200, { ok: true, cacheEntries: cache.size, sessions: sessionCount() });
    if (url.pathname === '/favicon.ico') return send(res, 204, 'image/x-icon', '');
    if (url.pathname === '/metrics') return json(res, 200, { cacheEntries: cache.size, sessions: sessionCount(), logs });
    if (url.pathname === '/' || url.pathname === '/reader/') return send(res, 200, 'text/html; charset=utf-8', await readFile(path.join(readerRoot, 'index.html')));
    if (url.pathname === '/reader/app.js' || url.pathname === '/reader/annotation-client.js') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(path.join(readerRoot, path.basename(url.pathname))));
    if (url.pathname === '/reader/service-worker.js') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(path.join(readerRoot, 'service-worker.js'), 'utf8'), { 'service-worker-allowed': '/' });
    if (url.pathname === '/governance/' || url.pathname === '/governance') return send(res, 200, 'text/html; charset=utf-8', await readFile(path.join(governanceRoot, 'index.html')));
    if (url.pathname === '/governance/app.js') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(path.join(governanceRoot, 'app.js')));
    if (url.pathname === '/compare/' || url.pathname === '/compare') return send(res, 200, 'text/html; charset=utf-8', await readFile(path.join(readerRoot, 'compare.html')));
    if (url.pathname === '/compare/app.js') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(path.join(readerRoot, 'compare.js')));
    if (url.pathname === '/governance/report') { const item = await manifest('demo'); return json(res, 200, { paperId: item.paperId, version: item.version, nodeCount: item.nodes.length, artifactCount: Object.keys(item.artifacts).length, builtAt: item.builtAt, checks: { manifestPresent: true, nodeAnchors: item.nodes.length } }); }
    if (url.pathname === '/papers') { const item = await manifest('demo'); return json(res, 200, [{ paperId: item.paperId, version: item.version, title: 'Living Papers Plus Demo' }]); }
    if (url.pathname === '/governance/report') { const requested = url.searchParams.get('paper'); const id = requested && safePart(requested) ? requested : 'demo'; const item = await paperSummary(id); return json(res, 200, { ...item, checks: { manifestPresent: true, nodeAnchors: item.nodeCount } }); }
    if (url.pathname === '/papers') return json(res, 200, await listPapers());
    if (session) { const prior = getSession(decodeURIComponent(session[1])); if (!prior) return json(res, 404, { error: 'unknown session' }); if (req.method === 'GET') return json(res, 200, prior); if (req.method === 'PATCH') { const next = { ...prior, ...await body(req), sessionId: prior.sessionId, schemaVersion: '1.0.0', updatedAt: new Date().toISOString() }; if (!validSession(next)) return json(res, 400, { error: 'invalid session payload' }); saveSession(next); return json(res, 200, next); } }
    const handoff = url.pathname.match(/^\/handoff\/([^/]+)$/);
    if (handoff) { const id = decodeURIComponent(handoff[1]); if (!getSession(id)) return send(res, 404, 'text/plain', 'Unknown session'); const target = `/?session=${encodeURIComponent(id)}`; const qr = await QRCode.toString(`${url.origin}${target}`, { type: 'svg', margin: 1, width: 220 }); return send(res, 200, 'text/html; charset=utf-8', handoffPage(qr, target)); }
    const annotations = url.pathname.match(/^\/sessions\/([^/]+)\/annotations$/);
    if (annotations) {
      const id = decodeURIComponent(annotations[1]); if (!getSession(id)) return json(res, 404, { error: 'unknown session' });
      const stored = annotationState(id) || Buffer.alloc(0);
      if (req.method === 'GET') return json(res, 200, { update: Buffer.from(stored).toString('base64') });
      if (req.method === 'POST') {
        const payload = await body(req); if (typeof payload.update !== 'string') return json(res, 400, { error: 'update must be base64' });
        const doc = new Y.Doc(); if (stored.length) Y.applyUpdate(doc, new Uint8Array(stored));
        try { Y.applyUpdate(doc, new Uint8Array(Buffer.from(payload.update, 'base64'))); } catch { return json(res, 400, { error: 'invalid Yjs update' }); }
        const merged = Y.encodeStateAsUpdate(doc); saveAnnotations(id, merged); return json(res, 200, { update: Buffer.from(merged).toString('base64') });
      }
    }
    const asset = url.pathname.match(/^\/papers\/([^/]+)\/assets\/(.+)$/);
    if (asset) { const id = safePart(decodeURIComponent(asset[1])); if (!id) return send(res, 404, 'text/plain', 'Not found'); const file = await safeFile(await bundleDir(id), decodeURIComponent(asset[2]).split('/')); return send(res, 200, mime(file), await readFile(file)); }
    const requestManifest = url.pathname.match(/^\/papers\/([^/]+)\/manifest$/);
    if (requestManifest) { const id = safePart(decodeURIComponent(requestManifest[1])); return id ? json(res, 200, await manifest(id)) : send(res, 404, 'text/plain', 'Not found'); }
    const section = url.pathname.match(/^\/papers\/([^/]+)\/sections\/([^/]+)$/);
    if (section) { const id = safePart(decodeURIComponent(section[1])), nodeId = decodeURIComponent(section[2]), view = ['desktop', 'mobile', 'assistive', 'static'].includes(url.searchParams.get('view')) ? url.searchParams.get('view') : 'desktop'; if (!id) return send(res, 404, 'text/plain', 'Not found'); const data = await manifest(id), node = data.nodes.find(item => item.id === nodeId); if (!node) return send(res, 404, 'text/plain', 'Unknown section'); const key = `${id}:0.1.0:${nodeId}:${view}`, hit = cache.get(key), value = hit || put(key, render(id, await readFile(path.join(await bundleDir(id), data.artifacts.html.path), 'utf8'), view, node)); log({ request: url.pathname, view, cacheHit: Boolean(hit), fallback: view === 'static' ? 'static' : 'none', durationMs: Math.round(performance.now() - start) }); return send(res, 200, 'text/html; charset=utf-8', value, { 'x-lp-cache': hit ? 'HIT' : 'MISS', 'x-lp-fallback': view === 'static' ? 'static' : 'none' }); }
    const rendered = url.pathname.match(/^\/papers\/([^/]+)\/nodes\/([^/]+)\/render$/);
    if (section) { const id = safePart(decodeURIComponent(section[1])), nodeId = decodeURIComponent(section[2]), view = ['desktop', 'mobile', 'assistive', 'static'].includes(url.searchParams.get('view')) ? url.searchParams.get('view') : 'desktop'; if (!id) return send(res, 404, 'text/plain', 'Not found'); const data = await manifest(id), node = data.nodes.find(item => item.id === nodeId); if (!node) return send(res, 404, 'text/plain', 'Unknown section'); const key = `${id}:0.1.0:${nodeId}:${view}`, hit = cache.get(key), value = hit || put(key, render(id, await readFile(path.join(await bundleDir(id), data.artifacts.html.path), 'utf8'), view, node, data)); log({ request: url.pathname, view, cacheHit: Boolean(hit), fallback: view === 'static' ? 'static' : 'none', durationMs: Math.round(performance.now() - start) }); return send(res, 200, 'text/html; charset=utf-8', value, { 'x-lp-cache': hit ? 'HIT' : 'MISS', 'x-lp-fallback': view === 'static' ? 'static' : 'none' }); }
    return send(res, 404, 'text/plain', 'Not found');
  } catch { return send(res, 404, 'text/plain', 'Not found'); }
}).listen(port, () => console.log(`edge listening on ${port}`));
