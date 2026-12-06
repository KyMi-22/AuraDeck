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
page.on('pageerror', (error) => errors.push(error.message));
const cdp = await context.newCDPSession(page);

const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', {
  type,
  touchPoints: type === 'touchEnd' ? [] : [{ x: 420, y }],
});

const dragTo = async (fromY, toY, steps, stepWait) => {
  await touch('touchStart', fromY);
  for (let step = 1; step <= steps; step += 1) {
    await touch('touchMove', fromY + (toY - fromY) * (step / steps));
    await page.waitForTimeout(stepWait);
  }
};

const release = async () => {
  await touch('touchEnd', 0);
  await page.waitForTimeout(700);
};

const swipe = async (fromY, toY, steps = 8, stepWait = 45) => {
  await dragTo(fromY, toY, steps, stepWait);
  await release();
};

const measure = () => page.evaluate(() => {
  const track = document.querySelector('.pager-track');
  const pager = document.querySelector('.pager');
  const pages = [...document.querySelectorAll('.pager-page')];
  const ty = new DOMMatrixReadOnly(getComputedStyle(track).transform).m42;
  const rects = pages.map((entry) => entry.getBoundingClientRect());
  return {
    hash: location.hash,
    ty,
    height: pager.clientHeight,
    gap: rects.length > 1 ? Math.round(rects[1].top - rects[0].bottom) : -1,
    visibility: pages.map((entry) => getComputedStyle(entry).visibility),
    activeIndex: pages.findIndex((entry) => entry.classList.contains('is-active')),
  };
});

try {
  await page.goto(`${base}/#home`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1600);

  const layout = await page.evaluate(() => {
    const pager = document.querySelector('.pager');
    const pages = [...document.querySelectorAll('.pager-page')];
    const mediaVisual = document.querySelector('.home-media-visual');
    const mediaCard = document.querySelector('.home-media');
    const bottomControls = mediaCard?.querySelector('.mt-auto');
    const timeline = mediaCard?.querySelector('[aria-label^="当前"]');
    return {
      timelineLabel: timeline?.getAttribute('aria-label') ?? '',
      timelineChildren: timeline?.children.length ?? 0,
      bottomGap: mediaCard && bottomControls
        ? Math.round(mediaCard.getBoundingClientRect().bottom - bottomControls.getBoundingClientRect().bottom)
        : -1,
      firstCardOpacity: getComputedStyle(document.querySelector('.home-page .card')).opacity,
      pages: pages.length,
      pager: { width: pager?.clientWidth ?? 0, height: pager?.clientHeight ?? 0 },
      pageSizes: pages.map((entry) => ({ width: entry.clientWidth, height: entry.clientHeight })),
      titles: ['呼吸主控', '监控进程', '音乐沉浸', '场景盒子', '工作台'].filter((title) => (pages[0]?.textContent ?? '').includes(title)),
      splitTitles: ['呼吸主控', '监控进程', '音乐沉浸', '场景盒子', '工作台'].filter((title) => document.querySelector(`h1[aria-label="${title}"]`)).length,
      overflowX: document.documentElement.scrollWidth - innerWidth,
      mediaVisualHeight: mediaVisual?.getBoundingClientRect().height ?? 0,
      mediaRailButton: Boolean(document.querySelector('button[aria-label="音乐沉浸"]')),
      pureButton: [...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === '纯享'),
      historyPanels: document.querySelectorAll('.scene-history').length,
      hash: location.hash,
    };
  });

  const rest = await measure();
  const homeVisible = rest.visibility.every((value, index) => value === (index === 0 ? 'visible' : 'hidden'));

  // The volume knob is a horizontal control: it must move volume, never the pager.
  const volumeBefore = await page.evaluate(() => fetch('/api/volume').then((response) => response.json()));
  const knob = page.locator('.pager-page.is-active [role="slider"][aria-label="系统音量"]');
  const knobBox = await knob.boundingBox();
  const knobBefore = Number(await knob.getAttribute('aria-valuenow'));
  const trackBeforeKnob = await measure();
  if (knobBox) {
    const cx = Math.round(knobBox.x + knobBox.width / 2);
    const cy = Math.round(knobBox.y + knobBox.height / 2);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
    for (let step = 1; step <= 6; step += 1) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + step * 10, y: cy }] });
      await page.waitForTimeout(40);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(700);
  }
  const knobAfter = Number(await knob.getAttribute('aria-valuenow'));
  const trackAfterKnob = await measure();
  await page.evaluate((volume) => fetch(`/api/volume?level=${volume.level}&muted=${volume.muted}`, { method: 'POST' }), volumeBefore);
  await page.waitForTimeout(700);
  const volumeAfter = await page.evaluate(() => fetch('/api/volume').then((response) => response.json()));
  const knobHorizontal = Boolean(knobBox)
    && knobAfter !== knobBefore
    && trackAfterKnob.hash === trackBeforeKnob.hash
    && Math.abs(trackAfterKnob.ty - trackBeforeKnob.ty) < 1
    && volumeAfter.level === volumeBefore.level
    && volumeAfter.muted === volumeBefore.muted;


  // Mid-drag: the next page must stay invisible and the track must resist the finger.
  await dragTo(360, 60, 6, 40);
  const mid = await measure();
  const rawDistance = 300;
  const midDelta = Math.abs(mid.ty - rest.ty);
  const nextPageHidden = mid.visibility[1] === 'hidden';
  const nextCardVisible = await page.locator('.pager-page').nth(1).locator('.card').first().isVisible().catch(() => false);
  await release();
  const afterDrag = await measure();

  await page.waitForTimeout(500);
  const monitor = await page.evaluate(() => ({
    hash: location.hash,
    iconsTotal: document.querySelectorAll('.monitor-list img').length,
    iconsLoaded: [...document.querySelectorAll('.monitor-list img')].filter((icon) => icon.complete && icon.naturalWidth > 0).length,
  }));

  // A long, fast flick may only advance one page.
  await dragTo(400, -100, 4, 12);
  const longMid = await measure();
  await release();
  const afterLong = await measure();

  // The last page rubber-bands instead of wrapping or jumping.
  await dragTo(400, 40, 5, 30);
  const edgeMid = await measure();
  await release();
  const afterEdge = await measure();

  await swipe(90, 330);
  const back = await measure();

  await page.locator('button[aria-label="工作台"]').click();
  await page.waitForTimeout(500);
  const settings = await page.evaluate(() => ({
    hash: location.hash,
    close: Boolean(document.querySelector('button[aria-label="关闭覆盖层"]')),
    pages: document.querySelectorAll('.pager-page').length,
  }));
  await page.locator('button[aria-label="关闭覆盖层"]').click();
  await page.waitForTimeout(400);

  await page.locator('button[aria-label="呼吸主控"]').click();
  await page.waitForTimeout(500);
  const railHome = await measure();
  await page.locator('.home-media').click({ position: { x: 300, y: 120 } });
  await page.waitForTimeout(600);
  const media = await page.evaluate(() => ({
    hash: location.hash,
    close: Boolean(document.querySelector('button[aria-label="关闭覆盖层"]')),
    pagerPages: document.querySelectorAll('.pager-page').length,
  }));
  await page.locator('button[aria-label="关闭覆盖层"]').click();
  await page.waitForTimeout(400);
  const mediaClosed = await page.evaluate(() => ({
    hash: location.hash,
    close: Boolean(document.querySelector('button[aria-label="关闭覆盖层"]')),
  }));

  await page.goto(`${base}/#scenes`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  const direct = await measure();
  const directExpected = -(2 * (direct.height + direct.gap));

  const boundary = (state, index) => Math.abs(state.ty + index * (state.height + state.gap)) < 1;


  const ok = errors.length === 0
    && layout.pages === 3
    && layout.titles.length === 0
    && layout.splitTitles === 0
    && layout.overflowX <= 1
    && layout.mediaVisualHeight >= 60
    && layout.timelineLabel.includes('当前') && layout.timelineLabel.includes('剩余')
    && layout.timelineChildren === 3
    && layout.bottomGap >= 0 && layout.bottomGap <= 24
    && layout.firstCardOpacity === '1'
    && !layout.mediaRailButton
    && !layout.pureButton
    && layout.historyPanels === 0
    && layout.pageSizes.every((size) => size.width === layout.pager.width && size.height === layout.pager.height)
    && rest.gap > 0
    && homeVisible
    && knobHorizontal
    && boundary(rest, 0)
    && mid.hash === '#home' && nextPageHidden && !nextCardVisible
    && midDelta > 1 && midDelta <= rawDistance * 0.5 + 1 && midDelta <= rest.height * 0.35 + 1
    && afterDrag.hash === '#monitor' && boundary(afterDrag, 1)
    && monitor.iconsTotal > 0 && monitor.iconsLoaded > 0
    && Math.abs(longMid.ty - afterDrag.ty) <= rest.height * 0.35 + 1
    && afterLong.hash === '#scenes' && boundary(afterLong, 2)
    && edgeMid.hash === '#scenes' && Math.abs(edgeMid.ty - afterLong.ty) <= rest.height * 0.12 + 1
    && afterEdge.hash === '#scenes' && boundary(afterEdge, 2)
    && back.hash === '#monitor' && boundary(back, 1)
    && settings.close && settings.pages === 3 && settings.hash === '#studio'
    && railHome.hash === '#home' && boundary(railHome, 0)
    && media.close && media.pagerPages === 3 && media.hash === '#media'
    && !mediaClosed.close && mediaClosed.hash === '#home'
    && direct.hash === '#scenes' && Math.abs(direct.ty - directExpected) < 1 && direct.activeIndex === 2;

  console.log(JSON.stringify({
    ok,
    layout,
    rest,
    knob: { knobBefore, knobAfter, trackBefore: trackBeforeKnob.ty, trackAfter: trackAfterKnob.ty, knobHorizontal, volumeBefore, volumeAfter },
    mid: { ...mid, midDelta, rawDistance, nextPageHidden, nextCardVisible },
    afterDrag,
    monitor,
    longMid,
    afterLong,
    edgeMid,
    afterEdge,
    back,
    settings,
    railHome,
    media,
    mediaClosed,
    direct: { ...direct, directExpected },
    errors,
  }, null, 2));
  if (!ok) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, errors, failure: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
