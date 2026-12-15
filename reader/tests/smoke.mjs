import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import * as Y from 'yjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const edge = spawn(process.execPath, ['edge/src/server.mjs'], { cwd: root, stdio: 'inherit', env: { ...process.env, SESSION_DB: '/tmp/lp-reader-smoke/sessions.sqlite' } });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

try {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const health = await fetch('http://127.0.0.1:3000/health');
      if (health.ok) break;
    } catch { /* Edge is still starting. */ }
    await delay(200);
    if (attempt === 29) throw new Error('edge did not become healthy');
  }
  await access('/usr/bin/chromium');
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:3000/');
  await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some(item => item.src.includes('/papers/demo/sections/sec:intro')));
  await page.locator('#annotation-text').fill('来自浏览器的协作批注');
  await page.locator('#annotation-add').click();
  await page.locator('#annotation-list').getByText('来自浏览器的协作批注').waitFor();
  const browserSessionId = await page.evaluate(() => localStorage.getItem('lp-session'));
  if (!browserSessionId) throw new Error('reader did not create a browser session');
  const secondPage = await context.newPage();
  await secondPage.goto(`http://127.0.0.1:3000/?session=${encodeURIComponent(browserSessionId)}`);
  await secondPage.locator('#annotation-list').getByText('来自浏览器的协作批注').waitFor();
  const serviceWorkerReady = await page.evaluate(() => Promise.race([
    navigator.serviceWorker.ready.then(() => true),
    new Promise(resolve => setTimeout(() => resolve(false), 5000))
  ]));
  if (!serviceWorkerReady) throw new Error('service worker did not become ready within 5 seconds');
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 5000 });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 5000 });
  await context.setOffline(true);
  const offlinePage = await context.newPage();
  await offlinePage.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 5000 });
  if (!await offlinePage.locator('#paper').count()) throw new Error('offline Reader shell was not served from the service worker cache');
  await context.setOffline(false);
  await offlinePage.close();
  await secondPage.close();
  const frame = page.frames().find(item => item.url().includes('/papers/demo/sections/sec:intro'));
  if (!frame || !frame.url().includes('/papers/demo/sections/sec:intro')) throw new Error('reader did not load the demo section');
  const first = await fetch('http://127.0.0.1:3000/papers/demo/sections/sec:intro?view=mobile');
  const second = await fetch('http://127.0.0.1:3000/papers/demo/sections/sec:intro?view=mobile');
  if (first.headers.get('x-lp-cache') !== 'MISS' || second.headers.get('x-lp-cache') !== 'HIT') throw new Error('edge cache did not report MISS then HIT');
  const created = await (await fetch('http://127.0.0.1:3000/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paperId: 'demo', paperVersion: '0.1.0', position: { nodeId: 'sec:intro', offset: 0 }, variables: {}, annotations: [], device: 'smoke' }) })).json();
  const restored = await (await fetch(`http://127.0.0.1:3000/sessions/${created.sessionId}`)).json();
  if (restored.sessionId !== created.sessionId) throw new Error('session was not restored');
  const writerA = new Y.Doc(), writerB = new Y.Doc();
  writerA.getMap('annotations').set('a', { nodeId: 'sec:intro', text: 'first device note' }); writerB.getMap('annotations').set('b', { nodeId: 'fig:curve', text: 'second device note' });
  for (const writer of [writerA, writerB]) {
    const update = Buffer.from(Y.encodeStateAsUpdate(writer)).toString('base64');
    const response = await fetch(`http://127.0.0.1:3000/sessions/${created.sessionId}/annotations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ update }) });
    if (!response.ok) throw new Error('Yjs annotation update failed');
  }
  const annotationState = await (await fetch(`http://127.0.0.1:3000/sessions/${created.sessionId}/annotations`)).json();
  const merged = new Y.Doc(); Y.applyUpdate(merged, new Uint8Array(Buffer.from(annotationState.update, 'base64')));
  if (merged.getMap('annotations').size !== 2) throw new Error('Yjs updates did not merge');
  const handoff = await (await fetch(`http://127.0.0.1:3000/handoff/${created.sessionId}`)).text();
  if (!handoff.includes('<svg') || !handoff.includes(`/?session=${created.sessionId}`)) throw new Error('handoff QR page was not rendered');
  const manifest = await (await fetch('http://127.0.0.1:3000/papers/demo/manifest')).json();
  const staticNode = manifest.nodes.find(node => node.outputs.static?.length);
  if (!staticNode) throw new Error('bundle has no static node for render fallback');
  const interactiveFigure = manifest.nodes.find(node => node.id === 'fig:curve');
  if (!interactiveFigure?.outputs.assistive?.altText || interactiveFigure.outputs.static.length < 3) throw new Error('rule alt text or multi-parameter snapshots missing');
  const assistive = await (await fetch(`http://127.0.0.1:3000/papers/demo/sections/${encodeURIComponent(interactiveFigure.id)}?view=assistive`)).text();
  if (!assistive.includes('图表说明：')) throw new Error('assistive view did not expose figure description');
  const dashboard = await (await fetch('http://127.0.0.1:3000/governance/report')).json();
  if (dashboard.nodeCount !== manifest.nodes.length) throw new Error('governance report is inconsistent with manifest');
  const params = encodeURIComponent(JSON.stringify({ viewport: 'mobile' }));
  const image1 = await fetch(`http://127.0.0.1:3000/papers/demo/nodes/${encodeURIComponent(staticNode.id)}/render?format=png&params=${params}`);
  const image2 = await fetch(`http://127.0.0.1:3000/papers/demo/nodes/${encodeURIComponent(staticNode.id)}/render?format=png&params=${params}`);
  if (!image1.ok || image1.headers.get('x-lp-cache') !== 'MISS' || image2.headers.get('x-lp-cache') !== 'HIT') throw new Error('parameterized static render cache did not report MISS then HIT');
  await browser.close();
  console.log('reader smoke test passed');
} finally {
  edge.kill('SIGTERM');
}
