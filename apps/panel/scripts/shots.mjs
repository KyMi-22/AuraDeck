import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const outDir = path.join(root, 'docs/shots');
const base = process.env.AURADECK_URL ?? 'http://127.0.0.1:17860';
const pages = ['home', 'monitor', 'media', 'scenes', 'studio'];
const sizes = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'landscape', width: 844, height: 390 },
];

const MOCK_MUSIC = {
  title: 'Bohemian Rhapsody',
  artist: 'Queen',
  album: 'A Night at the Opera',
  app: 'Spotify.exe',
  playing: true,
  posMs: 42_000,
  durMs: 355_000,
  artRev: 0,
  rate: 1,
  kind: 'music',
};
const MOCK_VIDEO = {
  title: '4K 演示视频 · 完整版',
  artist: 'Video Uploader',
  album: '',
  app: 'egolite',
  playing: true,
  posMs: 65_000,
  durMs: 1_800_000,
  artRev: 0,
  rate: 1,
  kind: 'video',
};

const MOCK_LYRICS = {
  status: 'ok',
  instrumental: false,
  title: 'Bohemian Rhapsody',
  artist: 'Queen',
  plain: null,
  synced: [
    '[00:36.00]Mama, just killed a man',
    "[00:40.00]<00:40.00>Put <00:40.40>a <00:40.62>gun <00:41.05>against <00:41.70>his <00:42.05>head",
    "[00:44.00]Pulled my trigger, now he's dead",
    '[00:48.00]Mama, life had just begun',
    "[00:52.00]But now I've gone and thrown it all away",
    '[00:58.00]Mama, ooo',
    "[01:02.00]Didn't mean to make you cry",
  ].join('\n'),
};

await mkdir(outDir, { recursive: true });

const launch = async () => {
  try {
    return await chromium.launch({ channel: 'msedge', headless: true });
  } catch {
    return await chromium.launch({
      executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      headless: true,
    });
  }
};

const browser = await launch();
const errors = [];

async function openPage(size, mockMedia) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  if (mockMedia) {
    await page.route('**/api/stream', (route) => route.abort());
    await page.route('**/api/state', async (route) => {
      const response = await fetch(`${base}/api/state`);
      const state = await response.json();
      state.media = mockMedia;
      state.gpu = { name: 'NVIDIA GeForce RTX 3050 Laptop GPU', util: 37, memUsedMb: 1346, memTotalMb: 4096 };
      state.cpuVendor = 'AMD';
      state.netLabel = 'Wi-Fi 6';
      await route.fulfill({ json: state });
    });
    await page.route('**/api/lyrics', (route) => route.fulfill({ json: MOCK_LYRICS }));
    await page.route('**/api/weather', async (route) => {
      const response = await fetch(`${base}/api/weather`);
      const weather = response.ok ? await response.json() : null;
      if (weather) await route.fulfill({ json: weather });
      else await route.fulfill({ status: 204, body: '' });
    });
  }
  page.on('console', (message) => {
    if (message.type() === 'error' && !mockMedia) errors.push(`${size.name}: ${message.text()}`);
  });
  page.on('pageerror', (error) => { if (!mockMedia) errors.push(`${size.name}: ${error.message}`); });
  return { context, page };
}

for (const size of sizes) {
  const { context, page } = await openPage(size, false);
  for (const name of pages) {
    await page.goto(`${base}/#${name}`, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(name === 'home' ? 1800 : 900);
    await page.screenshot({ path: path.join(outDir, `${size.name}-${name}.png`) });
  }

  if (size.name === 'desktop') {
    await page.goto(`${base}/#scenes`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    await page.getByText('新建场景', { exact: true }).first().click().catch(() => {});
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(outDir, 'desktop-scenes-editor.png') });
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(300);

    await page.goto(`${base}/#studio`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(900);
    await page.getByText('系统样本卡', { exact: true }).first().click().catch(() => {});
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(outDir, 'desktop-extension.png') });
    await page.getByLabel('返回').click().catch(() => {});

    for (const theme of ['solar', 'macaron', 'aurora', 'graphite']) {
      await page.evaluate((value) => localStorage.setItem('auradeck.theme', value), theme);
      await page.goto(`${base}/#home`, { waitUntil: 'domcontentloaded' });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(outDir, `desktop-theme-${theme}.png`) });
    }

    await page.evaluate(() => {
      localStorage.setItem('auradeck.theme', 'solar');
      document.documentElement.dataset.mode = 'day';
    });
    await page.goto(`${base}/#home`, { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);
    await page.evaluate(() => { document.documentElement.dataset.mode = 'day'; });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(outDir, 'desktop-theme-solar-day.png') });
  }
  await context.close();
}

for (const [name, mock] of [['music', MOCK_MUSIC], ['video', MOCK_VIDEO]]) {
  for (const size of sizes.filter((entry) => entry.name !== 'landscape')) {
    const { context, page } = await openPage(size, mock);
    for (const scene of ['home', 'media']) {
      await page.goto(`${base}/#${scene}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(scene === 'home' ? 2000 : 1300);
      await page.screenshot({ path: path.join(outDir, `${size.name}-${scene}-${name}.png`) });
    }
    await context.close();
  }
}

await browser.close();
console.log(JSON.stringify({ ok: errors.length === 0, errors }, null, 2));