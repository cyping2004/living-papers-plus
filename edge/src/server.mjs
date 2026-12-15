import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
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
  if (view === 'desktop') return source.replace(/<head([^>]*)>/i, `<head$1>${base}`);
  if (view === 'static') return `<!doctype html><meta charset="utf-8"><main><h1>${node.label}</h1><p>此视图使用静态回退内容。</p><p><a href="/papers/${encodeURIComponent(id)}/assets/demo-static.pdf">打开 PDF 快照</a></p></main>`;
  const style = view === 'mobile' ? '<style>body{margin:0;font:18px/1.55 system-ui}article{padding:1rem;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>' : '<style>body{font:18px/1.6 system-ui}article{max-width:72ch;margin:auto;padding:1rem}a:focus{outline:3px solid #125}</style>';
  const assistive = view === 'assistive' && node.outputs.assistive?.altText ? `<aside aria-label="图表说明"><strong>图表说明：</strong> ${node.outputs.assistive.altText}</aside>` : '';
  return source.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<head([^>]*)>/i, `<head$1>${base}${style}`).replace('<article', `<article aria-label="${node.label}"`).replace('</article>', `${assistive}</article>`);
};
const log = value => { logs.push({ schemaVersion: '1.0.0', timestamp: new Date().toISOString(), ...value }); if (logs.length > 200) logs.shift(); };
const handoffPage = (id, target) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>继续阅读</title><main><h1>继续阅读</h1><p>请在另一台设备打开此链接或扫描二维码。</p><p><a href="${target}">${target}</a></p>${id}</main>`;

createServer(async (req, res) => {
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
    if (url.pathname === '/governance/report') { const item = await manifest('demo'); return json(res, 200, { paperId: item.paperId, version: item.version, nodeCount: item.nodes.length, artifactCount: Object.keys(item.artifacts).length, builtAt: item.builtAt, checks: { manifestPresent: true, nodeAnchors: item.nodes.length } }); }
    if (url.pathname === '/papers') { const item = await manifest('demo'); return json(res, 200, [{ paperId: item.paperId, version: item.version, title: 'Living Papers Plus Demo' }]); }
    if (url.pathname === '/sessions' && req.method === 'POST') { const value = await body(req); if (!validSession(value)) return json(res, 400, { error: 'invalid session payload' }); const session = { ...value, schemaVersion: '1.0.0', sessionId: value.sessionId || randomUUID(), updatedAt: new Date().toISOString() }; saveSession(session); return json(res, 201, session); }
    const session = url.pathname.match(/^\/sessions\/([^/]+)$/);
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
    if (rendered) { const id = safePart(decodeURIComponent(rendered[1])), nodeId = decodeURIComponent(rendered[2]), format = url.searchParams.get('format'); if (!id || !['png', 'svg'].includes(format)) return send(res, 400, 'text/plain', 'format must be png or svg'); let params; try { params = url.searchParams.get('params') ? JSON.parse(url.searchParams.get('params')) : {}; } catch { return send(res, 400, 'text/plain', 'params must be JSON'); } const node = (await manifest(id)).nodes.find(item => item.id === nodeId), snapshot = node?.outputs.static?.[0], key = `render:${id}:${nodeId}:${format}:${JSON.stringify(params)}`, hit = cache.get(key); if (hit) return send(res, 200, hit.type, hit.body, { 'x-lp-cache': 'HIT', 'x-lp-fallback': 'static' }); if (!snapshot) return send(res, 404, 'text/plain', 'No static render available'); const file = await safeFile(await bundleDir(id), snapshot.split('/')); const value = put(key, { type: mime(file), body: await readFile(file) }); log({ request: url.pathname, view: 'static', cacheHit: false, fallback: 'static', durationMs: Math.round(performance.now() - start) }); return send(res, 200, value.type, value.body, { 'x-lp-cache': 'MISS', 'x-lp-fallback': 'static' }); }
    return send(res, 404, 'text/plain', 'Not found');
  } catch { return send(res, 404, 'text/plain', 'Not found'); }
}).listen(port, () => console.log(`edge listening on ${port}`));
