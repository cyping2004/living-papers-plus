import { createHash, createHmac, randomUUID } from 'node:crypto';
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
const log = value => { logs.push({ schemaVersion: '1.0.0', timestamp: new Date().toISOString(), ...value }); if (logs.length > 200) logs.shift(); };
const maxCacheEntries = Number(process.env.EDGE_CACHE_ENTRIES || 64);
const sessionFile = process.env.SESSION_DB || '/tmp/living-papers-plus/sessions.sqlite';
mkdirSync(path.dirname(sessionFile), { recursive: true });
const db = new DatabaseSync(sessionFile);
db.exec('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS annotation_docs (session_id TEXT PRIMARY KEY, update_blob BLOB NOT NULL, updated_at TEXT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS governance_baselines (paper_id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL)');

// Active SSE subscribers keyed by session id, each response paired with ephemeral presence metadata.
const subscribers = new Map();
const sseSend = (sessionId, event, data, options = {}) => {
  const group = subscribers.get(sessionId);
  if (!group) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const response of group.keys()) {
    if (options.only && options.only !== response) continue;
    if (options.except && options.except === response) continue;
    try { response.write(frame); } catch { /* closed */ }
  }
};
const presenceFor = sessionId => [...(subscribers.get(sessionId)?.values() || [])].map(client => ({ ...client }));
const broadcastPresence = sessionId => sseSend(sessionId, 'presence', { sessionId, clients: presenceFor(sessionId), updatedAt: new Date().toISOString() });
const heartbeats = setInterval(() => {
  for (const group of subscribers.values()) for (const response of group.keys()) { try { response.write(': keep-alive\n\n'); } catch { /* closed */ } }
}, 20000);
heartbeats.unref?.();

const mime = file => ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8' }[path.extname(file)] || 'application/octet-stream');
const send = (res, status, type, body, headers = {}) => { res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...headers }); res.end(body); };
const json = (res, status, value) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(value));
const safePart = value => /^[a-zA-Z0-9._:-]+$/.test(value) ? value : null;
const safeFile = async (base, parts) => {
  if (parts.some(part => !part || part === '.' || part === '..' || part.startsWith('.'))) throw Object.assign(new Error('invalid path'), { status: 404 });
  const file = path.resolve(base, ...parts);
  if (!file.startsWith(`${base}${path.sep}`) && file !== base) throw Object.assign(new Error('invalid path'), { status: 404 });
  await stat(file);
  return file;
};
const bundleDir = id => safeFile(root, [id, '0.1.0']);
const manifest = async id => JSON.parse(await readFile(path.join(await bundleDir(id), 'manifest.json'), 'utf8'));
const paperSummary = async id => { const item = await manifest(id); return { paperId: item.paperId, version: item.version, title: item.title || (item.paperId === 'demo' ? 'Living Papers Plus Demo' : item.paperId), nodeCount: item.nodes.length, artifactCount: Object.keys(item.artifacts || {}).length, builtAt: item.builtAt }; };
const listPapers = async () => { const papers = []; for (const entry of await readdir(root, { withFileTypes: true })) { if (!entry.isDirectory() || !safePart(entry.name)) continue; try { papers.push(await paperSummary(entry.name)); } catch { /* skip an incomplete bundle */ } } return papers; };
const put = (key, value) => { cache.delete(key); cache.set(key, value); if (cache.size > maxCacheEntries) cache.delete(cache.keys().next().value); return value; };
const sessionCount = () => db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count;
const getSession = id => { const row = db.prepare('SELECT payload FROM sessions WHERE id = ?').get(id); return row ? JSON.parse(row.payload) : null; };
const saveSession = session => db.prepare('INSERT OR REPLACE INTO sessions (id, payload, updated_at) VALUES (?, ?, ?)').run(session.sessionId, JSON.stringify(session), session.updatedAt);
const annotationState = id => db.prepare('SELECT update_blob FROM annotation_docs WHERE session_id = ?').get(id)?.update_blob;
const saveAnnotations = (id, update) => db.prepare('INSERT OR REPLACE INTO annotation_docs (session_id, update_blob, updated_at) VALUES (?, ?, ?)').run(id, Buffer.from(update), new Date().toISOString());
const getBaseline = id => { const row = db.prepare('SELECT payload FROM governance_baselines WHERE paper_id = ?').get(id); return row ? JSON.parse(row.payload) : null; };
const saveBaseline = value => db.prepare('INSERT OR REPLACE INTO governance_baselines (paper_id, payload, updated_at) VALUES (?, ?, ?)').run(value.paperId, JSON.stringify(value), new Date().toISOString());
const validSession = value => value && typeof value.paperId === 'string' && typeof value.paperVersion === 'string' && value.position && typeof value.position.nodeId === 'string' && Number.isInteger(value.position.offset) && value.position.offset >= 0 && value.variables && typeof value.variables === 'object' && Array.isArray(value.annotations) && typeof value.device === 'string';
const body = request => new Promise((resolve, reject) => { let raw = ''; request.on('data', part => { raw += part; if (raw.length > 1e6) reject(Object.assign(new Error('too large'), { status: 413 })); }); request.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(Object.assign(new Error('invalid JSON'), { status: 400 })); } }); request.on('error', reject); });
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const escapeRegExp = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const assetHref = (id, file) => `/papers/${encodeURIComponent(id)}/assets/${String(file).split('/').map(encodeURIComponent).join('/')}`;
const shotCaption = file => { const curve = /curve-n(\d+)/.exec(file); if (curve) return `n = ${curve[1]}`; if (file.includes('knitr')) return 'R 分析图'; return file.split('/').pop(); };
const withClass = (attrs, name) => /class="/.test(attrs) ? attrs.replace(/class="([^"]*)"/, `class="$1 ${name}"`) : `${attrs} class="${name}"`;
const banner = (kind, title, detail) => `<div class="lp-banner lp-banner-${kind}"><b>${title}</b><span>${detail}</span></div>`;
const bannerCss = '.lp-banner{display:flex;gap:.7rem;align-items:baseline;flex-wrap:wrap;margin:0;padding:.72rem 1rem;font:600 13px/1.45 "Segoe UI",system-ui}.lp-banner span{font-weight:500}.lp-banner-desktop{background:#102a36;color:#f4f7f8}.lp-banner-desktop b{color:#e8a317;letter-spacing:.08em}.lp-banner-desktop span{color:#d5e2ea}.lp-banner-mobile{background:#121a22;color:#f4f7f8}.lp-banner-mobile b{color:#8fd0c6;letter-spacing:.08em}.lp-banner-mobile span{color:#d5e2ea}.lp-banner-assistive{background:#1c140c;color:#fff6e8}.lp-banner-assistive b{color:#ffd27a;letter-spacing:.08em}';

const publicBase = req => {
  const configured = process.env.PUBLIC_BASE_URL;
  if (configured) return configured.replace(/\/$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  return `${proto}://${host}`;
};

const figureAnchor = node => {
  if (node.id.startsWith('fig:')) return { attr: 'id', value: node.id.slice(4) };
  const ordinal = /(\d+)\s*$/.exec(node.label || '');
  return ordinal ? { attr: 'data-counter', value: ordinal[1] } : null;
};
// Assistive view keeps the description next to the figure it explains.
const annotateAssistive = (html, data) => (data?.nodes || []).reduce((result, node) => {
  const alt = node.outputs?.assistive?.altText;
  if (node.type !== 'figure' || !alt) return result;
  const anchor = figureAnchor(node);
  if (!anchor) return result;
  const pattern = new RegExp(`<figure(?=[^>]*\\b${anchor.attr}="${escapeRegExp(anchor.value)}")([^>]*)>`, 'i');
  const note = `<aside class="lp-note" role="note" aria-label="图表说明"><strong>图表说明：</strong> ${escapeHtml(alt)}</aside>`;
  return result.replace(pattern, (match, attrs) => `${note}<figure${attrs}>`);
}, html);
// Mobile view swaps interactive cells for build-time snapshots from the manifest.
const degradeFigures = (html, data, id) => (data?.nodes || []).reduce((result, node) => {
  if (node.type !== 'figure' || !node.id.startsWith('fig:')) return result;
  const files = node.outputs?.static || [];
  if (!files.length) return result;
  const shot = files[Math.floor(files.length / 2)] || files[0];
  const alt = node.outputs?.assistive?.altText || `${node.label} 的构建期快照`;
  const pattern = new RegExp(`(<figure(?=[^>]*\\bid="${escapeRegExp(node.id.slice(4))}")[^>]*>[\\s\\S]*?)<cell-view[^>]*>\\s*</cell-view>([\\s\\S]*?</figure>)`, 'i');
  return result.replace(pattern, (match, before, after) => `${before}<img class="lp-degrade-shot" src="${assetHref(id, shot)}" alt="${escapeHtml(alt)}"><p class="lp-degrade-note">交互已降级为构建期快照（${escapeHtml(shotCaption(shot))}）</p>${after}`);
}, html);

const prepare = (id, source, { strip, viewClass, style, bannerHtml, label }) => {
  const base = `<base href="/papers/${encodeURIComponent(id)}/assets/">${strip ? '' : '<script type="importmap">{"imports":{"@living-papers/runtime":"/reader/vendor/lp-runtime.js"}}</script>'}<meta name="lp-view" content="${escapeHtml(viewClass.replace(/^lp-/, ''))}">`;
  let html = strip ? source.replace(/<script[\s\S]*?<\/script>/gi, '') : source;
  html = html.replace(/<head([^>]*)>/i, `<head$1>${base}`);
  html = html.replace(/<\/head>/i, `<style>${bannerCss}${style}</style></head>`);
  html = html.replace(/<body([^>]*)>/i, (_, attrs) => `<body${withClass(attrs, viewClass)}>${bannerHtml}`);
  if (label != null) html = html.replace(/<article([^>]*)>/i, (_, attrs) => `<article aria-label="${escapeHtml(label)}"${attrs}>`);
  return html;
};
const desktopStyle = '.lp-desktop article:has(aside.barnes-hut){width:auto!important;max-width:100%!important;margin-left:0!important;margin-right:0!important}aside.barnes-hut{position:static!important;float:right!important;clear:right!important;width:min(320px,34%)!important;max-width:34%!important;margin:.25rem 0 1rem 1.25rem!important;top:auto!important;z-index:auto!important}aside.barnes-hut .quadtree,aside.barnes-hut .quad{padding-top:0!important;margin-top:0!important}aside.barnes-hut barnes-hut,aside.barnes-hut .quad,aside.barnes-hut .quadtree{display:block;width:100%!important;max-width:100%!important;height:auto!important}aside.barnes-hut svg{width:100%!important;max-width:100%!important;height:auto!important}';
const mobileStyle = '.lp-mobile{background:#d5dee6!important;overflow-x:hidden!important}.lp-mobile article{width:min(430px,calc(100% - 24px))!important;max-width:100%!important;margin:12px auto 28px!important;padding:22px 18px 32px!important;background:#fff!important;border-radius:24px!important;box-shadow:0 16px 40px #10202c33!important;font-size:17px!important;line-height:1.65!important;overflow-wrap:anywhere}.lp-mobile .margin,.lp-mobile article aside,.lp-mobile figure,.lp-mobile pre,.lp-mobile .page{float:none!important;width:auto!important;max-width:100%!important;margin:1rem 0!important}.lp-mobile img,.lp-mobile canvas,.lp-mobile svg{max-width:100%!important;height:auto!important}.lp-mobile .lp-degrade-shot{display:block;width:100%!important;height:auto;border:1px solid #d5dee6;border-radius:12px;background:#fff}.lp-mobile .lp-degrade-note{margin:.45rem 0 0;color:#3d5160;font:600 13px/1.4 "Segoe UI",system-ui}.lp-mobile cell-view:empty::before{content:"此交互需要桌面版，离线静态版可查看归档";display:block;margin:.6rem 0;padding:.85rem .9rem;border-radius:12px;background:#e7eef3;color:#3d5160;font:600 14px/1.4 "Segoe UI",system-ui}.lp-mobile cell-view[inline]:empty::before,.lp-mobile cell-view[inline="true"]:empty::before{display:inline;padding:.1rem .45rem;border-radius:999px}';
const assistiveStyle = '.lp-assistive{--lp-bg:#fff6e8;--lp-fg:#1c140c;background:var(--lp-bg)!important;color:var(--lp-fg)!important;font-family:Georgia,"Palatino Linotype","Songti SC",serif!important;font-size:calc(21px * var(--lp-font-scale,1))!important;line-height:var(--lp-line-height,1.75)!important;overflow-x:hidden!important}.lp-assistive.lp-contrast{--lp-bg:#050505;--lp-fg:#ffffff}.lp-assistive article{width:min(68ch,calc(100% - 2rem))!important;max-width:100%!important;margin:1rem auto 2rem!important;padding:0 0 2rem!important;background:transparent!important}.lp-assistive h1,.lp-assistive h2{border-bottom:3px solid var(--lp-fg)!important;font-size:1.45em!important}.lp-assistive a{color:#9a3412!important;font-weight:700!important;text-decoration:underline!important}.lp-assistive.lp-contrast a{color:#ffd27a!important}.lp-assistive a:focus{outline:3px solid #9a3412!important;outline-offset:3px}.lp-assistive article aside.lp-note{float:none!important;clear:both!important;width:auto!important;max-width:100%!important;position:static!important;display:block!important;margin:0 0 .9rem!important;padding:.9rem 1.05rem!important;background:#1c140c!important;color:#fff6e8!important;border-radius:14px!important;font:600 .82em/1.55 "Segoe UI",system-ui!important}.lp-assistive.lp-contrast article aside.lp-note{background:#fff!important;color:#111!important;border:2px solid #ffd27a!important}.lp-assistive article aside.lp-note strong{color:#ffd27a}.lp-assistive.lp-contrast article aside.lp-note strong{color:#8a3d00}.lp-assistive .margin,.lp-assistive figure,.lp-assistive pre,.lp-assistive .page{float:none!important;width:auto!important;max-width:100%!important;margin:1rem 0!important}';

const renderStatic = (id, node, data, source = '') => {
  const pdf = data?.artifacts?.pdf?.path || 'demo-static.pdf';
  const title = data?.title || source.match(/<h1[^>]*>([^<]+)<\/h1>/i)?.[1]?.trim() || data?.paperId || id;
  const builtAt = String(data?.builtAt || '').replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
  const files = [...new Set((data?.nodes || []).flatMap(item => item.outputs?.static || []))];
  const shots = files.map(file => `<figure class="shot"><img src="${assetHref(id, file)}" alt="${escapeHtml(shotCaption(file))}" loading="lazy"><figcaption>${escapeHtml(shotCaption(file))}</figcaption></figure>`).join('') || '<p class="empty">这一版没有预先生成的图片。</p>';
  const artifacts = Object.entries(data?.artifacts || {}).map(([name, artifact]) => `<li><span>${escapeHtml(name)}</span><code>${escapeHtml(artifact.path)}</code><small>${escapeHtml(String(artifact.hash || '').slice(0, 12))}…</small></li>`).join('');
  const sectionLabel = node?.label ? `<span>当前章节 ${escapeHtml(node.label)}</span>` : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="lp-view" content="static"><meta name="lp-offline-fallback" content="1"><title>${escapeHtml(title)} · 静态归档</title><style>
body{margin:0;background:#e7dcc8;color:#2a2118;font:16px/1.55 Georgia,"Palatino Linotype","Songti SC",serif}
.sheet{max-width:780px;margin:26px auto;background:#fbf7ef;border:1px solid #c9b89a;box-shadow:0 18px 40px #3a2a141f;padding:26px 30px 34px}
.archive-head{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;justify-content:space-between;margin-bottom:10px}
.stamp{display:inline-block;padding:.22rem .6rem;border:2px solid #8a5a2b;color:#8a5a2b;letter-spacing:.14em;font:700 12px/1.2 "Segoe UI",system-ui}
.archive-actions{display:flex;gap:.5rem;flex-wrap:wrap}
a.btn{display:inline-block;padding:.55rem .85rem;border-radius:8px;text-decoration:none;font:600 14px/1 "Segoe UI",system-ui}
a.btn.primary{background:#2a2118;color:#fbf7ef}
a.btn.ghost{border:1px solid #b9a586;color:#4a3826;background:#fff8ec}
h1{margin:.2rem 0 .35rem;font-size:1.85rem;font-weight:700;line-height:1.25}
.meta{margin:0 0 .9rem;color:#6d5844;font:14px/1.6 "Segoe UI",system-ui;display:flex;flex-wrap:wrap;gap:.3rem .9rem}
.intro{margin:0 0 1rem;font-size:15px;line-height:1.65}
.layers{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0 0 1.15rem}
.layers div{padding:.55rem .65rem;background:#f3ead9;border:1px solid #e0d2ba;border-radius:8px;font:12px/1.45 "Segoe UI",system-ui;color:#5b4834}
.layers b{display:block;color:#2a2118;font-size:12px;letter-spacing:.04em}
h2{margin:1.3rem 0 .5rem;font-size:1.05rem;letter-spacing:.02em}
.shots{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
figure.shot{margin:0;background:#fff;border:1px solid #e2d5c3;border-radius:8px;padding:8px}
figure.shot img{width:100%;height:auto;display:block;border-radius:4px}
figcaption{margin-top:6px;font:13px/1.3 "Segoe UI",system-ui;color:#6d5844}
.empty{color:#6d5844}
details.provenance{margin-top:1.2rem;border:1px solid #d9c9ad;border-radius:8px;padding:.55rem .75rem;background:#fffaf1;font:13px/1.5 "Segoe UI",system-ui}
details.provenance summary{cursor:pointer;font-weight:700;color:#4a3826}
details.provenance ul{list-style:none;margin:.4rem 0 0;padding:0;display:grid;gap:.25rem}
details.provenance li{display:grid;grid-template-columns:4rem minmax(0,1fr) 8rem;gap:.4rem;align-items:baseline}
details.provenance code{font:12px/1.4 ui-monospace,Consolas,monospace;color:#2a2118;overflow-wrap:anywhere}
details.provenance small{color:#7a6752;font:11px/1.4 ui-monospace,Consolas,monospace}
@media(max-width:560px){.sheet{margin:0;padding:20px 16px 28px;border-left:0;border-right:0}.layers{grid-template-columns:1fr}details.provenance li{grid-template-columns:1fr}}
</style></head><body data-lp-view="static"><main class="sheet"><div class="archive-head"><p class="stamp">静态归档 · 离线回退</p><div class="archive-actions"><a class="btn primary" href="${assetHref(id, pdf)}">打开 PDF 快照</a><a class="btn ghost" href="/?paper=${encodeURIComponent(id)}&view=desktop" target="_top">返回交互阅读</a></div></div><h1>${escapeHtml(title)}</h1><p class="meta"><span>${escapeHtml(data?.paperId || id)} @ ${escapeHtml(data?.version || '0.1.0')}</span>${sectionLabel}<span>构建于 ${escapeHtml(builtAt)}</span></p><p class="intro">动态图不可用时打开这一页。下面的图片和 PDF 均由内容层在构建期算好，不依赖浏览器里的交互脚本。</p><div class="layers"><div><b>内容层</b>构建期快照与稳定节点</div><div><b>边缘层</b>静态回退与缓存分发</div><div><b>治理层</b>产物哈希与锚点可验证</div></div><h2>构建期参数快照</h2><div class="shots">${shots}</div><details class="provenance"><summary>内容包来源与产物哈希</summary><ul>${artifacts}</ul></details></main></body></html>`;
};

const render = (id, source, view, node, data) => {
  if (view === 'static') return renderStatic(id, node, data, source);
  if (view === 'desktop') return prepare(id, source, { strip: false, viewClass: 'lp-desktop', style: desktopStyle, bannerHtml: banner('desktop', '桌面交互', '保留原论文版式与页面内脚本；会话同步、批注、验证由外层阅读器承担'), label: null });
  if (view === 'mobile') return prepare(id, degradeFigures(source, data, id), {
    strip: true, viewClass: 'lp-mobile', bannerHtml: banner('mobile', '窄屏接力', '脚本已移除，交互位置降级为内容层构建期快照'), label: node.label, style: mobileStyle
  });
  const hasNotes = (data?.nodes || []).some(item => item.outputs?.assistive?.altText);
  const fallbackNote = hasNotes ? '' : '<aside class="lp-note" role="note" aria-label="图表说明"><strong>图表说明：</strong> 这一版没有单独的图表说明。</aside>';
  return prepare(id, annotateAssistive(source, data), {
    strip: true, viewClass: 'lp-assistive', bannerHtml: banner('assistive', '语义辅助', '大字高对比，图表说明贴近对应图片，可配合工具条朗读'), label: node.label, style: assistiveStyle
  }).replace(/<article([^>]*)>/, (match, attrs) => `<article${attrs}>${fallbackNote}`);
};

const handoffPage = (target, qr) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>继续阅读</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e2420;color:#f3f6f4;font:16px/1.5 "Segoe UI",system-ui}main{width:min(32rem,calc(100% - 2rem));background:#14302b;border:1px solid #ffffff22;border-radius:18px;padding:1.4rem}h1{margin:0 0 .4rem;font-size:1.4rem}a{color:#e8a317}svg{display:block;margin:1rem auto;background:#fff;border-radius:12px}</style></head><body><main><h1>在另一台设备继续</h1><p>打开下面的链接，或扫描二维码。阅读位置、视图和批注属于同一个会话，并会实时同步。</p><p><a href="${target}">${target}</a></p>${qr}</main></body></html>`;

const chooseSnapshot = (files, params) => files.find(file => { const curve = /curve-n(\d+)/.exec(file); return curve && Number(params?.n) === Number(curve[1]); }) || files[0];
const sha256 = value => createHash('sha256').update(value).digest('hex');
const astAt = (ast, pointer) => pointer.split('/').filter(Boolean).reduce((value, part) => value?.[part], ast);
const signingKey = () => process.env.GOVERNANCE_SIGNING_KEY || 'living-papers-plus-local-dev-key';
const hmac = value => createHmac('sha256', signingKey()).update(value).digest('hex');
const sortedObject = value => Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)));

const bundleSnapshot = data => {
  const artifacts = sortedObject(Object.fromEntries(Object.entries(data.artifacts || {}).map(([name, artifact]) => [name, artifact.hash])));
  const nodes = sortedObject(Object.fromEntries((data.nodes || []).map(node => [node.id, node.contentHash])));
  const fingerprint = sha256(JSON.stringify({ paperId: data.paperId, version: data.version, sourceHash: data.sourceHash, artifacts, nodes }));
  return { paperId: data.paperId, version: data.version, sourceHash: data.sourceHash, fingerprint, signature: hmac(fingerprint), artifacts, nodes };
};
const diffMap = (before = {}, after = {}) => ({
  added: Object.keys(after).filter(key => !(key in before)).sort(),
  removed: Object.keys(before).filter(key => !(key in after)).sort(),
  changed: Object.keys(after).filter(key => key in before && before[key] !== after[key]).sort()
});
const baselineReport = (id, snapshot) => {
  let baseline = getBaseline(id);
  let established = false;
  if (!baseline) { baseline = { ...snapshot, createdAt: new Date().toISOString() }; saveBaseline(baseline); established = true; }
  const artifacts = diffMap(baseline.artifacts, snapshot.artifacts);
  const nodes = diffMap(baseline.nodes, snapshot.nodes);
  const sourceHashChanged = baseline.sourceHash !== snapshot.sourceHash;
  const identical = !sourceHashChanged && baseline.fingerprint === snapshot.fingerprint
    && !artifacts.added.length && !artifacts.removed.length && !artifacts.changed.length
    && !nodes.added.length && !nodes.removed.length && !nodes.changed.length;
  return {
    status: established ? 'established' : identical ? 'match' : 'changed',
    matches: identical,
    baselineFingerprint: baseline.fingerprint,
    baselineSignature: baseline.signature,
    baselineSourceHash: baseline.sourceHash,
    baselineCreatedAt: baseline.createdAt,
    sourceHashChanged,
    artifacts, nodes,
    changedCount: artifacts.added.length + artifacts.removed.length + artifacts.changed.length + nodes.added.length + nodes.removed.length + nodes.changed.length + (sourceHashChanged ? 1 : 0)
  };
};
const verifyRuntime = async () => {
  try {
    const dir = path.join(readerRoot, 'vendor');
    const meta = JSON.parse(await readFile(path.join(dir, 'lp-runtime.manifest.json'), 'utf8'));
    const file = await safeFile(dir, ['lp-runtime.js']);
    const content = await readFile(file);
    const actualHash = sha256(content);
    const passed = actualHash === meta.sha256 && content.length === meta.bytes;
    return { file: meta.file || '/reader/vendor/lp-runtime.js', name: meta.name, version: meta.version, upstreamCommit: meta.upstreamCommit, cdnBase: meta.cdnBase, expectedHash: meta.sha256, actualHash, bytes: content.length, passed };
  } catch (error) { return { file: '/reader/vendor/lp-runtime.js', passed: false, error: error.message }; }
};
const verifyVendorMirror = async () => {
  const dir = path.join(readerRoot, 'vendor', 'cdn');
  const failures = [];
  let fileCount = 0;
  try {
    const meta = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'));
    for (const entry of meta.files || []) {
      fileCount += 1;
      const relative = String(entry.file || '').replace(/^\/reader\/vendor\/cdn\//, '');
      const parts = relative.split('/');
      if (!relative || parts.some(part => !part || part === '.' || part === '..')) { failures.push(`${relative || entry.file}: invalid path`); continue; }
      try {
        const content = await readFile(path.join(dir, ...parts));
        if (sha256(content) !== entry.sha256) failures.push(`${relative}: hash does not match mirror manifest`);
      } catch { failures.push(`${relative}: missing mirror file`); }
    }
  } catch (error) { failures.push(`manifest: ${error.message}`); }
  return { fileCount, passed: failures.length === 0, failures };
};

// Runtime verification mirrors the governance CLI: artifact hashes, HTML anchors, AST hashes,
// executable JS/runtime hashes, local dependency mirror, fingerprint/signature and baseline diff.
const verifyBundle = async id => {
  const data = await manifest(id);
  const dir = await bundleDir(id);
  const failures = [];
  try {
    const html = await readFile(path.join(dir, data.artifacts?.html?.path || 'index.html'), 'utf8');
    for (const [name, artifact] of Object.entries(data.artifacts || {})) {
      try {
        const hash = sha256(await readFile(path.join(dir, artifact.path)));
        if (hash !== artifact.hash) failures.push(`${name}: hash does not match file`);
      } catch { failures.push(`${name}: missing file`); }
    }
    let ast = null;
    try { ast = JSON.parse(await readFile(path.join(dir, data.artifacts?.ast?.path || 'demo.ast.json'), 'utf8')); } catch { failures.push('ast: missing or invalid file'); }
    for (const node of data.nodes || []) {
      if (!html.includes(`data-lp-id="${node.id}"`)) failures.push(`${node.id}: missing HTML anchor`);
      if (ast && node.outputs?.ast?.path && sha256(JSON.stringify(astAt(ast, node.outputs.ast.path))) !== node.contentHash) failures.push(`${node.id}: missing or changed AST node`);
    }
  } catch (error) { failures.push(`bundle: ${error.message}`); }
  const runtime = await verifyRuntime();
  if (!runtime.passed) failures.push(runtime.error ? `runtime: ${runtime.error}` : 'runtime: hash does not match vendor manifest');
  const vendorMirror = await verifyVendorMirror();
  for (const failure of vendorMirror.failures) failures.push(`vendor: ${failure}`);
  const snapshot = bundleSnapshot(data);
  const baseline = baselineReport(id, snapshot);
  const signature = { algorithm: 'HMAC-SHA256', keyId: process.env.GOVERNANCE_SIGNING_KEY ? 'env:GOVERNANCE_SIGNING_KEY' : 'local-dev-key', value: snapshot.signature, valid: snapshot.signature === hmac(snapshot.fingerprint) };
  return { paperId: data.paperId, version: data.version, checkedNodes: (data.nodes || []).length, checkedArtifacts: Object.keys(data.artifacts || {}).length, checkedRuntime: runtime.passed, checkedVendorFiles: vendorMirror.fileCount, passed: failures.length === 0, failures, checkedAt: new Date().toISOString(), fingerprint: snapshot.fingerprint, signature, runtime, vendorMirror, baseline };
};

createServer(async (req, res) => {
  const start = performance.now(), url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/health') return json(res, 200, { ok: true, cacheEntries: cache.size, sessions: sessionCount() });
    if (url.pathname === '/favicon.ico') return send(res, 204, 'image/x-icon', '');
    if (url.pathname === '/metrics') return json(res, 200, { cacheEntries: cache.size, sessions: sessionCount(), logs });
    if (url.pathname === '/' || url.pathname === '/reader/') return send(res, 200, 'text/html; charset=utf-8', await readFile(path.join(readerRoot, 'index.html')));
    if (url.pathname === '/reader/app.js' || url.pathname === '/reader/annotation-client.js') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(path.join(readerRoot, path.basename(url.pathname))));
    if (url.pathname === '/reader/service-worker.js') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(path.join(readerRoot, 'service-worker.js'), 'utf8'), { 'service-worker-allowed': '/' });
    if (url.pathname.startsWith('/reader/vendor/')) {
      const parts = url.pathname.slice('/reader/vendor/'.length).split('/').map(decodeURIComponent);
      const file = await safeFile(path.join(readerRoot, 'vendor'), parts);
      return send(res, 200, mime(file), await readFile(file));
    }
    if (url.pathname === '/governance/' || url.pathname === '/governance') return send(res, 200, 'text/html; charset=utf-8', await readFile(path.join(governanceRoot, 'index.html')));
    if (url.pathname === '/governance/app.js') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(path.join(governanceRoot, 'app.js')));
    if (url.pathname === '/compare/' || url.pathname === '/compare') return send(res, 200, 'text/html; charset=utf-8', await readFile(path.join(readerRoot, 'compare.html')));
    if (url.pathname === '/compare/app.js') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(path.join(readerRoot, 'compare.js')));
    if (url.pathname === '/governance/report') {
      const requested = url.searchParams.get('paper'); const id = requested && safePart(requested) ? requested : 'demo';
      const item = await paperSummary(id);
      const verification = await verifyBundle(id);
      return json(res, 200, { ...item, checks: { manifestPresent: true, nodeAnchors: verification.checkedNodes, runtime: verification.checkedRuntime, vendorMirror: verification.vendorMirror.passed, baseline: verification.baseline.status, verification }, verification, fingerprint: verification.fingerprint, signature: verification.signature, baseline: verification.baseline, runtime: verification.runtime, vendorMirror: verification.vendorMirror });
    }
    if (url.pathname === '/papers') return json(res, 200, await listPapers());
    if (url.pathname === '/sessions' && req.method === 'POST') { const value = await body(req); if (!validSession(value)) return json(res, 400, { error: 'invalid session payload' }); const created = { ...value, schemaVersion: '1.0.0', sessionId: typeof value.sessionId === 'string' && value.sessionId ? value.sessionId : randomUUID(), updatedAt: new Date().toISOString() }; saveSession(created); return json(res, 201, created); }
    const sessionEvents = url.pathname.match(/^\/sessions\/([^/]+)\/events$/);
    if (sessionEvents && req.method === 'GET') {
      const id = decodeURIComponent(sessionEvents[1]); if (!getSession(id)) return json(res, 404, { error: 'unknown session' });
      const clientId = (url.searchParams.get('clientId') || '').trim().slice(0, 64) || randomUUID().slice(0, 8);
      const name = (url.searchParams.get('name') || '').trim().slice(0, 32) || `读者 ${clientId.slice(0, 4)}`;
      const device = (url.searchParams.get('device') || '').trim().slice(0, 80) || '浏览器';
      const requestedView = url.searchParams.get('view');
      const view = ['desktop', 'mobile', 'assistive', 'static'].includes(requestedView) ? requestedView : 'desktop';
      const sectionParam = url.searchParams.get('section');
      const client = { clientId, name, device, view, section: sectionParam && safePart(sectionParam) ? sectionParam : '', joinedAt: new Date().toISOString() };
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' });
      let group = subscribers.get(id); if (!group) { group = new Map(); subscribers.set(id, group); }
      group.set(res, client);
      res.write(`event: ready\ndata: ${JSON.stringify({ sessionId: id, clientId, updatedAt: new Date().toISOString(), clients: presenceFor(id) })}\n\n`);
      broadcastPresence(id);
      const cleanup = () => { const active = subscribers.get(id); if (!active || !active.has(res)) return; active.delete(res); if (!active.size) subscribers.delete(id); else broadcastPresence(id); };
      req.on('close', cleanup); res.on('error', cleanup);
      return;
    }
    const sessionHandoff = url.pathname.match(/^\/sessions\/([^/]+)\/handoff$/);
    if (sessionHandoff && req.method === 'GET') {
      const id = decodeURIComponent(sessionHandoff[1]); if (!getSession(id)) return json(res, 404, { error: 'unknown session' });
      const base = publicBase(req), target = `${base}/?session=${encodeURIComponent(id)}`;
      const svg = await QRCode.toString(target, { type: 'svg', margin: 1, width: 220 });
      return json(res, 200, { target, page: `${base}/handoff/${encodeURIComponent(id)}`, svg });
    }
    const session = url.pathname.match(/^\/sessions\/([^/]+)$/);
    if (session) {
      const sid = decodeURIComponent(session[1]);
      if (req.method === 'GET') { const prior = getSession(sid); if (!prior) return json(res, 404, { error: 'unknown session' }); return json(res, 200, prior); }
      if (req.method === 'PATCH') {
        const patch = await body(req);
        const prior = getSession(sid); if (!prior) return json(res, 404, { error: 'unknown session' });
        const next = { ...prior, ...patch, sessionId: prior.sessionId, schemaVersion: '1.0.0', updatedAt: new Date().toISOString() };
        if (!validSession(next)) return json(res, 400, { error: 'invalid session payload' });
        saveSession(next);
        const group = subscribers.get(sid);
        let presenceChanged = false;
        if (group && patch.variables?.clientId) {
          for (const client of group.values()) {
            if (client.clientId !== patch.variables.clientId) continue;
            if (['desktop', 'mobile', 'assistive', 'static'].includes(patch.variables.view) && client.view !== patch.variables.view) { client.view = patch.variables.view; presenceChanged = true; }
            if (typeof patch.position?.nodeId === 'string' && safePart(patch.position.nodeId) && client.section !== patch.position.nodeId) { client.section = patch.position.nodeId; presenceChanged = true; }
          }
        }
        sseSend(sid, 'session', next);
        if (presenceChanged) broadcastPresence(sid);
        return json(res, 200, next);
      }
    }
    const handoff = url.pathname.match(/^\/handoff\/([^/]+)$/);
    if (handoff) {
      const id = decodeURIComponent(handoff[1]); if (!getSession(id)) return send(res, 404, 'text/plain', 'Unknown session');
      const target = `${publicBase(req)}/?session=${encodeURIComponent(id)}`;
      const qr = await QRCode.toString(target, { type: 'svg', margin: 1, width: 220 });
      return send(res, 200, 'text/html; charset=utf-8', handoffPage(target, qr));
    }
    const annotations = url.pathname.match(/^\/sessions\/([^/]+)\/annotations$/);
    if (annotations) {
      const id = decodeURIComponent(annotations[1]);
      if (req.method === 'GET') {
        const prior = getSession(id); if (!prior) return json(res, 404, { error: 'unknown session' });
        const stored = annotationState(id) || Buffer.alloc(0);
        return json(res, 200, { update: Buffer.from(stored).toString('base64') });
      }
      if (req.method === 'POST') {
        const payload = await body(req);
        if (!getSession(id)) return json(res, 404, { error: 'unknown session' });
        if (typeof payload.update !== 'string') return json(res, 400, { error: 'update must be base64' });
        // Read stored state after the body arrives so concurrent merges do not overwrite each other.
        const stored = annotationState(id) || Buffer.alloc(0);
        const doc = new Y.Doc(); if (stored.length) Y.applyUpdate(doc, new Uint8Array(stored));
        try { Y.applyUpdate(doc, new Uint8Array(Buffer.from(payload.update, 'base64'))); } catch { return json(res, 400, { error: 'invalid Yjs update' }); }
        const merged = Y.encodeStateAsUpdate(doc);
        saveAnnotations(id, merged);
        sseSend(id, 'annotations', { sessionId: id, updatedAt: new Date().toISOString() });
        return json(res, 200, { update: Buffer.from(merged).toString('base64') });
      }
    }
    const asset = url.pathname.match(/^\/papers\/([^/]+)\/assets\/(.+)$/);
    if (asset) { const id = safePart(decodeURIComponent(asset[1])); if (!id) return send(res, 404, 'text/plain', 'Not found'); const file = await safeFile(await bundleDir(id), decodeURIComponent(asset[2]).split('/')); return send(res, 200, mime(file), await readFile(file)); }
    const requestManifest = url.pathname.match(/^\/papers\/([^/]+)\/manifest$/);
    if (requestManifest) { const id = safePart(decodeURIComponent(requestManifest[1])); return id ? json(res, 200, await manifest(id)) : send(res, 404, 'text/plain', 'Not found'); }
    const verify = url.pathname.match(/^\/papers\/([^/]+)\/verify$/);
    if (verify) {
      const id = safePart(decodeURIComponent(verify[1]));
      if (!id) return send(res, 404, 'text/plain', 'Not found');
      const report = await verifyBundle(id);
      log({ request: url.pathname, view: 'verify', cacheHit: false, fallback: 'none', durationMs: Math.round(performance.now() - start) });
      return json(res, 200, report);
    }
    const baselineRoute = url.pathname.match(/^\/papers\/([^/]+)\/baseline$/);
    if (baselineRoute) {
      if (req.method !== 'POST') return json(res, 405, { error: 'method must be POST' });
      const id = safePart(decodeURIComponent(baselineRoute[1]));
      if (!id) return send(res, 404, 'text/plain', 'Not found');
      const data = await manifest(id);
      const baseline = { ...bundleSnapshot(data), createdAt: new Date().toISOString() };
      saveBaseline(baseline);
      log({ request: url.pathname, view: 'baseline', cacheHit: false, fallback: 'none', durationMs: Math.round(performance.now() - start) });
      return json(res, 200, { paperId: id, baseline });
    }
    const section = url.pathname.match(/^\/papers\/([^/]+)\/sections\/([^/]+)$/);
    if (section) {
      const id = safePart(decodeURIComponent(section[1])), nodeId = decodeURIComponent(section[2]), view = ['desktop', 'mobile', 'assistive', 'static'].includes(url.searchParams.get('view')) ? url.searchParams.get('view') : 'desktop';
      if (!id) return send(res, 404, 'text/plain', 'Not found');
      const data = await manifest(id), node = data.nodes.find(item => item.id === nodeId);
      if (!node) return send(res, 404, 'text/plain', 'Unknown section');
      const contentVersion = data.artifacts?.html?.hash?.slice(0, 12) || data.version || '0.1.0';
      const key = `${id}:${contentVersion}:${nodeId}:${view}`, hit = cache.get(key);
      const value = hit || put(key, render(id, await readFile(path.join(await bundleDir(id), data.artifacts.html.path), 'utf8'), view, node, data));
      log({ request: url.pathname, view, cacheHit: Boolean(hit), fallback: view === 'static' ? 'static' : 'none', durationMs: Math.round(performance.now() - start) });
      return send(res, 200, 'text/html; charset=utf-8', value, { 'x-lp-cache': hit ? 'HIT' : 'MISS', 'x-lp-fallback': view === 'static' ? 'static' : 'none', 'x-lp-view': view, 'x-lp-content-version': contentVersion });
    }
    const rendered = url.pathname.match(/^\/papers\/([^/]+)\/nodes\/([^/]+)\/render$/);
    if (rendered) {
      const id = safePart(decodeURIComponent(rendered[1])), nodeId = decodeURIComponent(rendered[2]), format = url.searchParams.get('format');
      if (!id || !['png', 'svg'].includes(format)) return send(res, 400, 'text/plain', 'format must be png or svg');
      let params; try { params = url.searchParams.get('params') ? JSON.parse(url.searchParams.get('params')) : {}; } catch { return send(res, 400, 'text/plain', 'params must be JSON'); }
      const data = await manifest(id);
      const node = data.nodes.find(item => item.id === nodeId), files = node?.outputs.static || [], snapshot = chooseSnapshot(files, params);
      const contentVersion = data.artifacts?.html?.hash?.slice(0, 12) || data.version || '0.1.0';
      const key = `render:${id}:${contentVersion}:${nodeId}:${format}:${JSON.stringify(params)}`, hit = cache.get(key);
      if (hit) return send(res, 200, hit.type, hit.body, { 'x-lp-cache': 'HIT', 'x-lp-fallback': 'static' });
      if (!snapshot) return send(res, 404, 'text/plain', 'No static render available');
      const file = await safeFile(await bundleDir(id), snapshot.split('/'));
      const value = put(key, { type: mime(file), body: await readFile(file) });
      log({ request: url.pathname, view: 'static', cacheHit: false, fallback: 'static', durationMs: Math.round(performance.now() - start) });
      return send(res, 200, value.type, value.body, { 'x-lp-cache': 'MISS', 'x-lp-fallback': 'static' });
    }
    return send(res, 404, 'text/plain', 'Not found');
  } catch (error) {
    console.error(req.method, url.pathname, error);
    const status = error?.status || (error?.code === 'ENOENT' ? 404 : 500);
    return send(res, status, 'text/plain', status === 500 ? 'Internal server error' : (error?.message || 'Not found'));
  }
}).listen(port, () => console.log(`edge listening on ${port}`));
