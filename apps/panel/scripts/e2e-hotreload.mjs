import { chromium } from 'playwright-core';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const base = process.env.AURADECK_URL ?? 'http://127.0.0.1:17860';
const root = path.join(process.env.APPDATA ?? '', 'AuraDeck', 'extensions', 'e2e-hot');
const manifest = { id: 'e2e-hot', name: 'E2E Hot Reload', version: '0.1.0', description: 'hot reload', icon: 'sparkles', entry: 'index.html', width: 320, height: 200, permissions: ['state.read'] };
const pageHtml = '<!doctype html><html><body style="background:#0E100F;color:#FFFCE1">hot</body></html>';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await rm(root, { recursive: true, force: true });
  await page.goto(base + '/#studio', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, 'manifest.json'), JSON.stringify(manifest, null, 2));
  await writeFile(path.join(root, 'index.html'), pageHtml);
  await page.getByText('E2E Hot Reload', { exact: true }).waitFor({ timeout: 6000 });
  await rm(root, { recursive: true, force: true });
  await page.waitForTimeout(1200);
  const gone = (await page.getByText('E2E Hot Reload', { exact: true }).count()) === 0;
  console.log(JSON.stringify({ ok: gone && errors.length === 0, gone, errors }, null, 2));
  if (!gone) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, errors, failure: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await rm(root, { recursive: true, force: true });
  await browser.close();
}
