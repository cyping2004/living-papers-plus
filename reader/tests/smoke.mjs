import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const edge = spawn(process.execPath, ['edge/src/server.mjs'], { cwd: root, stdio: 'inherit' });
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
  const page = await browser.newPage();
  await page.goto(`file://${path.join(root, 'reader/index.html')}`);
  const frame = page.frames().find(item => item.url().includes('/papers/demo/sections/sec:intro'));
  if (!frame || !frame.url().includes('/papers/demo/sections/sec:intro')) throw new Error('reader did not load the demo section');
  await browser.close();
  console.log('reader smoke test passed');
} finally {
  edge.kill('SIGTERM');
}
