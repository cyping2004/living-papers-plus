import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import * as Y from 'yjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const edge = spawn(process.execPath, ['edge/src/server.mjs'], { cwd: root, stdio: 'inherit', env: { ...process.env, SESSION_DB: '/tmp/lp-reader-smoke/sessions.sqlite' } });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const assert = (condition, message) => { if (!condition) throw new Error(message); };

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
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('http://127.0.0.1:3000/');
  await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some(item => item.src.includes('/papers/demo/sections/') && item.src.includes('view=desktop')));
  const desktopFrame = page.frames().find(item => item.url().includes('view=desktop'));
  assert(desktopFrame && await desktopFrame.locator('.lp-banner-desktop').count() === 1, 'desktop view did not load the demo section');
  await page.waitForFunction(() => document.querySelector('#pill-verify')?.textContent.includes('治理通过'), null, { timeout: 6000 });

  await page.locator('#annotation-text').fill('来自浏览器的协作批注');
  await page.locator('#annotation-add').click();
  await page.locator('#annotation-list').getByText('来自浏览器的协作批注').waitFor();
  const browserSessionId = await page.evaluate(() => localStorage.getItem('lp-session'));
  assert(browserSessionId, 'reader did not create a browser session');
  const secondPage = await context.newPage();
  await secondPage.goto(`http://127.0.0.1:3000/?session=${encodeURIComponent(browserSessionId)}`);
  await secondPage.locator('#annotation-list').getByText('来自浏览器的协作批注').waitFor();

  await page.locator('button[data-view="mobile"]').click();
  await page.waitForFunction(() => document.body.dataset.view === 'mobile');
  await secondPage.waitForFunction(() => document.body.dataset.view === 'mobile', null, { timeout: 6000 });
  const mobileFrame = page.frames().find(item => item.url().includes('view=mobile'));
  await mobileFrame.waitForSelector('img.lp-degrade-shot', { timeout: 6000 });
  assert(await mobileFrame.locator('p.lp-degrade-note').count() >= 1, 'mobile view did not degrade figure to a build-time snapshot');
  await page.locator('button[data-mobile-tab="outline"]').click();
  assert(await page.locator('#outline').isVisible(), 'mobile bottom tab did not open the outline sheet');

  await page.locator('button[data-view="assistive"]').click();
  await page.waitForFunction(() => document.body.dataset.view === 'assistive');
  assert(await page.locator('#assistive-tools').isVisible(), 'assistive toolbar is not visible');
  const assistiveFrame = page.frames().find(item => item.url().includes('view=assistive'));
  await assistiveFrame.waitForSelector('aside.lp-note', { timeout: 6000 });
  await page.locator('#a11y-font-inc').click();
  assert(await assistiveFrame.evaluate(() => document.documentElement.style.getPropertyValue('--lp-font-scale')) === '1.1', 'assistive font scale was not applied');
  await page.locator('#a11y-contrast').click();
  assert(await assistiveFrame.evaluate(() => document.body.classList.contains('lp-contrast')), 'assistive contrast mode was not applied');

  await page.locator('button[data-view="static"]').click();
  await page.waitForFunction(() => document.body.dataset.view === 'static');
  const staticFrame = page.frames().find(item => item.url().includes('view=static'));
  await staticFrame.waitForSelector('details.provenance', { timeout: 6000 });
  assert((await staticFrame.textContent('body')).includes('内容包来源与产物哈希'), 'static view did not render provenance details');
  assert(await page.locator('[data-panel="provenance"]').isVisible(), 'static view did not focus the provenance panel');

  await page.locator('button[data-view="desktop"]').click();
  await page.waitForFunction(() => document.body.dataset.view === 'desktop');

  const serviceWorkerReady = await page.evaluate(() => Promise.race([
    navigator.serviceWorker.ready.then(() => true),
    new Promise(resolve => setTimeout(() => resolve(false), 5000))
  ]));
  assert(serviceWorkerReady, 'service worker did not become ready within 5 seconds');
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 5000 });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 5000 });
  await context.setOffline(true);
  const offlinePage = await context.newPage();
  await offlinePage.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 5000 });
  assert(await offlinePage.locator('#paper').count(), 'offline Reader shell was not served from the service worker cache');
  const offlineHealth = await offlinePage.evaluate(async () => {
    try { const response = await fetch('/health'); return response.ok ? 'cached' : 'error'; } catch { return 'network-error'; }
  });
  assert(offlineHealth === 'network-error', 'health API should never be served from the offline cache');
  await context.setOffline(false);
  await offlinePage.close();
  await secondPage.close();

  const frame = page.frames().find(item => item.url().includes('view=desktop'));
  assert(frame && await frame.locator('.lp-banner-desktop').count() === 1, 'reader did not keep the desktop section after reload');
  assert(pageErrors.length === 0, `uncaught browser errors: ${pageErrors.join(' | ')}`);

  const first = await fetch('http://127.0.0.1:3000/papers/demo/sections/sec:intro?view=mobile');
  const second = await fetch('http://127.0.0.1:3000/papers/demo/sections/sec:intro?view=mobile');
  assert(first.headers.get('x-lp-cache') === 'MISS' && second.headers.get('x-lp-cache') === 'HIT', 'edge cache did not report MISS then HIT');
  const created = await (await fetch('http://127.0.0.1:3000/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paperId: 'demo', paperVersion: '0.1.0', position: { nodeId: 'sec:intro', offset: 0 }, variables: {}, annotations: [], device: 'smoke' }) })).json();
  const restored = await (await fetch(`http://127.0.0.1:3000/sessions/${created.sessionId}`)).json();
  assert(restored.sessionId === created.sessionId, 'session was not restored');
  const writerA = new Y.Doc(), writerB = new Y.Doc();
  writerA.getMap('annotations').set('a', { nodeId: 'sec:intro', text: 'first device note' });
  writerB.getMap('annotations').set('b', { nodeId: 'fig:curve', text: 'second device note' });
  for (const writer of [writerA, writerB]) {
    const update = Buffer.from(Y.encodeStateAsUpdate(writer)).toString('base64');
    const response = await fetch(`http://127.0.0.1:3000/sessions/${created.sessionId}/annotations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ update }) });
    assert(response.ok, 'Yjs annotation update failed');
  }
  const annotationState = await (await fetch(`http://127.0.0.1:3000/sessions/${created.sessionId}/annotations`)).json();
  const merged = new Y.Doc();
  Y.applyUpdate(merged, new Uint8Array(Buffer.from(annotationState.update, 'base64')));
  assert(merged.getMap('annotations').size === 2, 'Yjs updates did not merge');
  const handoff = await (await fetch(`http://127.0.0.1:3000/handoff/${created.sessionId}`)).text();
  assert(handoff.includes('<svg') && handoff.includes(`/?session=${created.sessionId}`), 'handoff QR page was not rendered');
  const manifest = await (await fetch('http://127.0.0.1:3000/papers/demo/manifest')).json();
  const staticNode = manifest.nodes.find(node => node.outputs.static?.length);
  assert(staticNode, 'bundle has no static node for render fallback');
  const interactiveFigure = manifest.nodes.find(node => node.id === 'fig:curve');
  assert(interactiveFigure?.outputs.assistive?.altText && interactiveFigure.outputs.static.length >= 3, 'rule alt text or multi-parameter snapshots missing');
  const assistive = await (await fetch(`http://127.0.0.1:3000/papers/demo/sections/${encodeURIComponent(interactiveFigure.id)}?view=assistive`)).text();
  assert(assistive.includes('图表说明：'), 'assistive view did not expose figure description');
  const verification = await (await fetch('http://127.0.0.1:3000/papers/demo/verify')).json();
  assert(verification.passed === true && verification.checkedNodes === manifest.nodes.length, 'content bundle verification failed');
  assert(verification.checkedArtifacts === Object.keys(manifest.artifacts).length && manifest.artifacts.bundleJs, 'executable bundleJs was not included in artifact verification');
  assert(verification.runtime?.passed && verification.checkedRuntime, 'browser runtime hash verification did not pass');
  assert(verification.vendorMirror?.passed && verification.checkedVendorFiles >= 60, 'local dependency mirror verification did not pass');
  assert(Boolean(verification.fingerprint) && verification.signature?.valid && verification.signature?.algorithm === 'HMAC-SHA256', 'content fingerprint or HMAC signature missing');
  const baselineReset = await fetch('http://127.0.0.1:3000/papers/demo/baseline', { method: 'POST' });
  assert(baselineReset.ok, 'setting governance baseline failed');
  const dashboard = await (await fetch('http://127.0.0.1:3000/governance/report')).json();
  assert(dashboard.nodeCount === manifest.nodes.length && dashboard.verification.passed === true, 'governance report is inconsistent with verification');
  assert(dashboard.baseline?.status === 'match' && dashboard.signature?.valid === true, 'governance baseline or signature report is inconsistent');
  const localVendor = await fetch('http://127.0.0.1:3000/reader/vendor/cdn/manifest.json');
  assert(localVendor.ok, 'local dependency mirror manifest was not served');
  const params = encodeURIComponent(JSON.stringify({ viewport: 'mobile' }));
  const image1 = await fetch(`http://127.0.0.1:3000/papers/demo/nodes/${encodeURIComponent(staticNode.id)}/render?format=png&params=${params}`);
  const image2 = await fetch(`http://127.0.0.1:3000/papers/demo/nodes/${encodeURIComponent(staticNode.id)}/render?format=png&params=${params}`);
  assert(image1.ok && image1.headers.get('x-lp-cache') === 'MISS' && image2.headers.get('x-lp-cache') === 'HIT', 'parameterized static render cache did not report MISS then HIT');
  await browser.close();
  console.log('reader smoke test passed');
} finally {
  edge.kill('SIGTERM');
}
