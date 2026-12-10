import { chromium } from 'playwright-core';

const base = process.env.AURADECK_URL ?? 'http://127.0.0.1:17860';
const name = 'E2E Smoke ' + Date.now().toString(36);
const renamed = name + ' X';
const triggerProcess = 'auradeck-e2e-' + Date.now().toString(36) + '.exe';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => errors.push(error.message));

const cleanup = async () => {
  try {
    await page.evaluate(async (sceneName) => {
      const list = await fetch('/api/scenes').then((r) => r.json());
      for (const scene of list.scenes ?? []) {
        if (scene.name === sceneName) await fetch(`/api/scenes/${encodeURIComponent(scene.id)}`, { method: 'DELETE' });
      }
    }, renamed);
  } catch { /* best effort */ }
};

try {
  await page.goto(`${base}/#scenes`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);

  await page.getByRole('button', { name: '新建场景' }).click();
  await page.getByPlaceholder('例如 游戏空间').fill(name);
  await page.getByPlaceholder('输入进程名，例如 game.exe').fill(triggerProcess);
  await page.getByRole('button', { name: '添加', exact: true }).click();
  await page.getByRole('button', { name: '创建场景' }).click();
  await page.getByText(name, { exact: true }).first().waitFor({ timeout: 5000 });

  const card = page.locator('article').filter({ hasText: name }).first();
  await card.getByRole('button', { name: `编辑场景 ${name}` }).click();
  await page.getByPlaceholder('例如 游戏空间').fill(renamed);
  await page.getByRole('switch', { name: '仅全屏时触发' }).click();
  await page.getByLabel('电源条件').selectOption('ac');
  await page.getByLabel('时间窗开始').fill('08:00');
  await page.getByRole('button', { name: '保存修改' }).click();
  await page.getByText('时间窗需要同时填写开始与结束', { exact: true }).waitFor({ timeout: 4000 });
  await page.getByLabel('时间窗结束').fill('23:00');
  await page.getByRole('button', { name: '保存修改' }).click();
  await page.getByText(renamed, { exact: true }).first().waitFor({ timeout: 5000 });

  const edited = page.locator('article').filter({ hasText: renamed }).first();
  for (const label of ['全屏', '08:00–23:00', '接通电源']) {
    await edited.getByText(label, { exact: true }).waitFor({ timeout: 4000 });
  }

  await edited.getByRole('button', { name: '手动进入' }).click();
  await page.getByRole('button', { name: '退出当前场景' }).waitFor({ timeout: 5000 });
  await page.waitForTimeout(2600);
  const afterEnter = await page.evaluate(async () => fetch('/api/scenes/history').then((r) => r.json()));
  const entered = afterEnter.some((entry) => entry.name === renamed && entry.kind === 'enter' && entry.manual === true);
  const autoLeft = afterEnter.some((entry) => entry.name === renamed && entry.kind === 'leave');
  if (!entered || autoLeft) throw new Error('manual fullscreen scene should stay active until the user leaves');

  await page.getByRole('button', { name: '退出当前场景' }).click();
  await page.waitForTimeout(900);
  const afterLeave = await page.evaluate(async () => fetch('/api/scenes/history').then((r) => r.json()));
  const left = afterLeave.some((entry) => entry.name === renamed && entry.kind === 'leave');
  if (!left) throw new Error('scene history did not record the manual leave');

  await page.getByRole('button', { name: '触发记录' }).click();
  const drawer = page.getByRole('region', { name: '场景触发记录' });
  await drawer.waitFor({ timeout: 5000 });
  await drawer.getByText(renamed, { exact: false }).first().waitFor({ timeout: 5000 });
  await drawer.getByRole('button', { name: '关闭触发记录' }).click();

  await edited.getByRole('button', { name: `编辑场景 ${renamed}` }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '删除场景' }).click();
  await page.waitForTimeout(900);
  if (await page.locator('article').filter({ hasText: renamed }).count()) throw new Error('scene card is still visible after delete');

  console.log(JSON.stringify({ ok: errors.length === 0, errors, scene: renamed, history: { entered, left } }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ ok: false, errors, failure: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await cleanup();
  await browser.close();
}
