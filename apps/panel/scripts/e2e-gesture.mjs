import { chromium } from 'playwright-core';

const base = process.env.AURADECK_URL ?? 'http://127.0.0.1:17860';
const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
  ],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => errors.push(error.message));

try {
  await page.goto(`${base}/#studio`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await page.getByRole('switch', { name: '启用手势控制' }).click();

  // The model + WASM are ~38 MB from localhost; a fake camera starts immediately.
  const running = page.getByText('识别中 · 画面仅在本机处理');
  const failed = page.getByText(/启动失败|加载失败|权限被拒绝|未检测到|被其他程序占用/);
  await Promise.race([
    running.waitFor({ timeout: 30000 }),
    failed.first().waitFor({ timeout: 30000 }),
  ]);

  const status = await page.locator('text=识别中 · 画面仅在本机处理').count()
    ? 'running'
    : await page.locator('text=/启动失败|加载失败|权限被拒绝|未检测到|被其他程序占用/').first().innerText();
  const preview = await page.locator('video[aria-label="手势摄像头预览（镜像）"]').isVisible();
  await page.screenshot({ path: '../../docs/shots/desktop-gesture.png' });

  await page.getByRole('switch', { name: '启用手势控制' }).click();
  await page.waitForTimeout(600);
  const stopped = await page.locator('text=手势控制已关闭').count();
  console.log(JSON.stringify({ ok: status === 'running' && preview && stopped > 0 && errors.length === 0, status, preview, stopped: stopped > 0, errors }, null, 2));
  if (status !== 'running') process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, errors, failure: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}