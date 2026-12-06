import { chromium } from 'playwright-core';

const cdpUrl = process.env.ANDROID_CDP ?? 'http://127.0.0.1:9222';
const out = 'D:/Project/AuraDeck/docs/shots';
const browser = await chromium.connectOverCDP(cdpUrl);
const contexts = browser.contexts();
const pages = contexts.flatMap((context) => context.pages());
const page = pages.find((entry) => entry.url().includes('17860/#home'))
  ?? pages.find((entry) => entry.url().includes('17860'))
  ?? pages[0];
if (!page) throw new Error('no WebView page at ' + cdpUrl);
const errors = [];
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => errors.push(error.message));

const cdp = await page.context().newCDPSession(page);
await cdp.send('Network.enable');
await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1800);

const baseline = await page.evaluate(async () => {
  const reg = await navigator.serviceWorker?.ready;
  const manifest = await fetch('/manifest.webmanifest').then((r) => ({ status: r.status, type: r.headers.get('content-type') }));
  return {
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    overflowX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
    safe: {
      left: getComputedStyle(document.querySelector('.app-main')).paddingLeft,
      right: getComputedStyle(document.querySelector('.app-main')).paddingRight,
    },
    standalone: matchMedia('(display-mode: standalone)').matches,
    sw: reg?.active?.state ?? 'none',
    controller: Boolean(navigator.serviceWorker?.controller),
    caches: await caches.keys(),
    manifest,
    url: location.href,
    title: document.title,
  };
});

await page.locator('button[aria-label="场景盒子"]').click();
await page.waitForTimeout(700);
const scenes = await page.evaluate(() => {
  const card = document.querySelector('article');
  const decorations = [...(card?.querySelectorAll('[aria-hidden="true"]') ?? [])];
  const rows = [...document.querySelectorAll('article')].map((entry) => ({
    width: entry.getBoundingClientRect().width,
    overflowX: entry.scrollWidth - entry.clientWidth,
  }));
  return {
    page: location.hash,
    decorations: decorations.map((node) => getComputedStyle(node).display),
    rows,
  };
});
await page.screenshot({ path: `${out}/phone-real-scenes-fixed.png` });

const mediaKind = await page.evaluate(async () => {
  const state = await fetch('/api/state').then((r) => r.json());
  return state.media?.kind ?? 'none';
});
await page.locator('button[aria-label="呼吸主控"]').click();
await page.waitForTimeout(500);
await page.locator('.home-media').click({ position: { x: 220, y: 120 } });
await page.waitForTimeout(2200);
const mediaPage = await page.evaluate(() => {
  const overlay = document.querySelector('.fixed.inset-0');
  const text = overlay?.textContent ?? '';
  return {
    hash: location.hash,
    close: Boolean(document.querySelector('button[aria-label="关闭覆盖层"]')),
    videoSpectrum: text.includes('AUDIO SPECTRUM'),
    musicLyrics: text.includes('LYRICS'),
    empty: text.includes('桌面媒体未在播放'),
    overflowX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
  };
});
await page.screenshot({ path: `${out}/phone-real-media-live.png` });
await page.locator('button[aria-label="关闭覆盖层"]').click();
await page.waitForTimeout(500);
const beforeSwipe = await page.evaluate(() => location.hash);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 520 }] });
for (const y of [470, 420, 370, 320, 260]) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 300, y }] });
  await page.waitForTimeout(30);
}
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(600);
const afterSwipe = await page.evaluate(() => location.hash);

await page.locator('button[aria-label="呼吸主控"]').click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/phone-real-home-fixed.png` });

await cdp.send('Network.emulateNetworkConditions', {
  offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
});
await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
await page.waitForTimeout(1800);
const offline = await page.evaluate(() => ({
  title: document.title,
  root: Boolean(document.querySelector('#root')?.children.length),
  banner: document.body.innerText.includes('Agent 离线'),
  controller: Boolean(navigator.serviceWorker?.controller),
}));
await page.screenshot({ path: `${out}/phone-real-offline.png` });
await cdp.send('Network.emulateNetworkConditions', {
  offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
});
await page.waitForTimeout(1200);
await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);
await page.locator('button[aria-label="呼吸主控"]').click();
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/phone-real-home-final.png` });

const networkNoise = errors.filter((text) => text.includes('ERR_INTERNET_DISCONNECTED'));
const runtimeErrors = errors.filter((text) => !text.includes('ERR_INTERNET_DISCONNECTED'));
const result = {
  ok: runtimeErrors.length === 0
    && baseline.title === 'AuraDeck'
    && baseline.overflowX <= 1
    && baseline.sw === 'activated'
    && baseline.controller
    && baseline.manifest.status === 200
    && baseline.manifest.type === 'application/manifest+json'
    && scenes.decorations.every((display) => display === 'none')
    && scenes.rows.every((row) => row.overflowX <= 1)
    && mediaPage.hash === '#media'
    && mediaPage.close
    && mediaPage.overflowX <= 1
    && (mediaKind === 'video' ? mediaPage.videoSpectrum : mediaKind === 'music' ? mediaPage.musicLyrics : mediaPage.empty)
    && beforeSwipe !== afterSwipe
    && offline.root
    && offline.banner,
  baseline,
  scenes,
  mediaPage: { kind: mediaKind, ...mediaPage },
  swipe: { before: beforeSwipe, after: afterSwipe },
  offline,
  runtimeErrors,
  expectedOfflineNetworkErrors: networkNoise.length,
};
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
await browser.close();