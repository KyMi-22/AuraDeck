import { chromium } from 'playwright-core';

const base = process.env.AURADECK_URL ?? 'http://127.0.0.1:17860';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({
  viewport: { width: 864, height: 432 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1,
});
const page = await context.newPage();
const errors = [];
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => errors.push(error.message));
const cdp = await context.newCDPSession(page);

const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
  type,
  touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
});

try {
  await page.goto(`${base}/#home`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1600);
  await page.evaluate(() => localStorage.removeItem('auradeck.quick.v1'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1600);

  const layout = await page.evaluate(() => {
    const panel = document.querySelector('.quick-actions');
    const track = document.querySelector('.quick-track');
    const pages = [...document.querySelectorAll('.quick-page')];
    const tiles = [...pages[0].querySelectorAll('.quick-card')];
    const first = tiles[0].getBoundingClientRect();
    const second = tiles[1].getBoundingClientRect();
    const third = tiles[2].getBoundingClientRect();
    return {
      pages: pages.length,
      tilesOnFirstPage: tiles.length,
      labels: tiles.map((tile) => tile.textContent?.trim() ?? ''),
      iconSize: Math.round(tiles[0].querySelector('span')?.getBoundingClientRect().width ?? 0),
      iconLeftOfLabel: tiles.every((tile) => {
        const icon = tile.querySelector('span')?.getBoundingClientRect();
        const label = tile.querySelector('span > span')?.getBoundingClientRect();
        return Boolean(icon && label) && icon.right <= label.left + 1;
      }),
      gap: Math.round(second.left - first.right),
      twoColumns: Math.abs(second.top - first.top) < 1
        && third.top > first.top + 1
        && Math.abs(third.left - first.left) < 1,
      visibility: pages.map((entry) => getComputedStyle(entry).visibility),
      trackTransform: getComputedStyle(track).transform,
      panelHeight: Math.round(panel.getBoundingClientRect().height),
    };
  });

  // Horizontal drag inside the panel pages the tiles without moving the deck.
  const box = await page.locator('.quick-pager').boundingBox();
  const cx = Math.round(box.x + box.width / 2);
  const cy = Math.round(box.y + box.height / 2);
  await touch('touchStart', cx, cy);
  for (let step = 1; step <= 6; step += 1) {
    await touch('touchMove', cx - step * 20, cy);
    await page.waitForTimeout(40);
  }
  const mid = await page.evaluate(() => ({
    hash: location.hash,
    ty: Math.round(new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.pager-track')).transform).m42),
    tx: Math.round(new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.quick-track')).transform).m41),
    visibility: [...document.querySelectorAll('.quick-page')].map((entry) => getComputedStyle(entry).visibility),
    dots: [...document.querySelectorAll('.quick-actions button[aria-label^="第"]')].findIndex((dot) => dot.className.includes('w-5')),
  }));
  await touch('touchEnd', cx, cy);
  await page.waitForTimeout(700);
  const afterDrag = await page.evaluate(() => ({
    hash: location.hash,
    tx: Math.round(new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.quick-track')).transform).m41),
    dots: [...document.querySelectorAll('.quick-actions button[aria-label^="第"]')].findIndex((dot) => dot.className.includes('w-5')),
    pages: document.querySelectorAll('.quick-page').length,
  }));

  // The add tile lives on the last page; jump there and open the picker.
  await page.locator('.quick-actions button[aria-label^="第"]').last().click();
  await page.waitForTimeout(600);
  const lastPage = await page.evaluate(() => ({
    dots: [...document.querySelectorAll('.quick-actions button[aria-label^="第"]')].findIndex((dot) => dot.className.includes('w-5')),
    hasAddTile: Boolean(document.querySelector('.quick-page.is-active button[title="添加快捷方式"]')),
  }));
  await page.locator('.quick-page.is-active button[title="添加快捷方式"]').click();
  await page.getByText('添加快捷方式', { exact: true }).first().waitFor({ timeout: 4000 });
  await page.getByRole('button', { name: /锁定/ }).first().click();
  await page.getByText('已添加', { exact: true }).first().waitFor({ timeout: 4000 });
  await page.getByRole('button', { name: '完成' }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('auradeck.quick.v1') || '[]'));
  if (!saved.includes('lock')) throw new Error('lock was not persisted');

  // The catalog exposes the memory cleanup bound to the process page's Clear button.
  const clearBinding = await page.evaluate(async () => {
    const catalog = await fetch('/api/quick').then((response) => response.json());
    return {
      inCatalog: catalog.some((item) => item.id === 'clearmemory'),
      quickTile: Boolean(document.querySelector('.quick-card[title="清理内存"]')),
    };
  });

  // Metric blocks jump to the process monitor, where Clear sits next to the title.
  await page.getByRole('button', { name: /GPU .*进程监控/ }).click();
  await page.waitForFunction(() => location.hash === '#monitor', null, { timeout: 4000 });
  const monitor = page.locator('.pager-page.is-active');
  await monitor.getByRole('heading', { name: '活跃进程' }).waitFor({ timeout: 4000 });
  const clearButton = monitor.getByRole('button', { name: 'Clear', exact: true });
  const clearBox = await clearButton.boundingBox();
  const titleBox = await monitor.getByRole('heading', { name: '活跃进程' }).boundingBox();

  const ok = errors.length === 0
    && layout.pages >= 2
    && layout.tilesOnFirstPage === 4
    && layout.labels[0] === '一键静音'
    && layout.iconSize >= 38 // phone landscape pins 40px, desktop uses 48px
    && layout.iconLeftOfLabel
    && layout.twoColumns
    && layout.gap > 0
    && layout.visibility[0] === 'visible'
    && mid.hash === '#home' && mid.ty === 0 && mid.tx < 0
    && mid.visibility.filter((value) => value === 'hidden').length === layout.pages - 1
    && mid.dots === 0
    && afterDrag.hash === '#home' && afterDrag.dots === 1 && afterDrag.tx < 0
    && lastPage.dots === afterDrag.pages - 1 && lastPage.hasAddTile
    && clearBinding.inCatalog && clearBinding.quickTile
    && Boolean(clearBox) && Boolean(titleBox)
    && clearBox.x > titleBox.x;

  console.log(JSON.stringify({ ok, layout, mid, afterDrag, lastPage, saved, clearBinding, clear: { x: clearBox?.x, titleX: titleBox?.x }, errors }, null, 2));
  if (!ok) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, errors, failure: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
