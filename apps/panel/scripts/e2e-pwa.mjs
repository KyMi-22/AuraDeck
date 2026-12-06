import { chromium } from 'playwright-core';
const base = process.env.AURADECK_URL ?? 'http://127.0.0.1:17860';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1800);
  const manifest = await page.evaluate(async () => {
    const r = await fetch('/manifest.webmanifest');
    const body = await r.json();
    return { status: r.status, type: r.headers.get('content-type'), name: body.name, orientation: body.orientation };
  });
  const sw = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(() => resolve(null), 6000)),
    ]);
    return reg ? (reg.active?.state ?? 'installing') : 'timeout';
  });
  await page.waitForTimeout(800);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(1600);
  const offline = await page.evaluate(() => ({
    title: document.title,
    hasRoot: Boolean(document.querySelector('#root')?.children.length),
    offlineBanner: document.body.innerText.includes('Agent 离线'),
  }));
  await page.screenshot({ path: '../../docs/shots/landscape-offline.png' });
  await context.setOffline(false);
  console.log(JSON.stringify({ ok: manifest.status === 200 && sw === 'activated' && offline.hasRoot && offline.offlineBanner && errors.length === 0, manifest, sw, offline, errors }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ ok: false, errors, failure: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
