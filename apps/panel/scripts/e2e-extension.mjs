import { chromium } from 'playwright-core';

const base = process.env.AURADECK_URL ?? 'http://127.0.0.1:17860';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => errors.push(error.message));

try {
  await page.goto(`${base}/#studio`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await page.getByText('系统样本卡', { exact: true }).first().click();
  const frame = page.frameLocator('iframe');
  await frame.locator('#probe').click();
  await frame.locator('#result').filter({ hasText: 'CPU' }).waitFor({ timeout: 5000 });
  const result = await frame.locator('#result').innerText();
  console.log(JSON.stringify({ ok: errors.length === 0, errors, result }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ ok: false, errors, failure: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}